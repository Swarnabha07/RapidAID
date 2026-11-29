/**
 * RapidAID demo seed (T8 rewrite) - DEVELOPMENT PROJECTS ONLY.
 *
 * What it does: creates clearly-labelled simulated demo documents in a Firebase project, using
 * your own firebase-tools login (Firestore REST API, create-only):
 *   reports (8), escalationLog (2), alerts (3) and the matching private alertAudit records (3).
 * All ids start with "seed-". All data comes from scripts/seed-data.mjs (canonical schemas,
 * fictional Kolkata coordinates, no photos, no AI provenance).
 *
 * What it NEVER does:
 *  - overwrite, update or delete anything: every write is "create only", an existing document
 *    is skipped; there is no cleanup logic;
 *  - touch Firebase Authentication accounts, passwords, custom claims or users/{uid} documents
 *    (unless you explicitly opt in with SEED_CREATE_TEST_USERS=yes, and then only NEW accounts
 *    are created: an account that already exists is left exactly as it is);
 *  - print tokens or passwords.
 *
 * Required environment (shell or .env.local):
 *   NEXT_PUBLIC_FIREBASE_PROJECT_ID   the project to seed
 *   SEED_CONFIRM_PROJECT              must equal that project id (typed confirmation)
 * Optional:
 *   SEED_DRY_RUN=yes                  build and validate every document, write NOTHING, no login needed
 *   SEED_ALLOW_DEFAULT_PROJECT=yes    needed only if the project is the default one in .firebaserc
 *   SEED_CREATE_TEST_USERS=yes        also create NEW test accounts (needs SEED_TEST_PASSWORD, 14+
 *                                     characters, and NEXT_PUBLIC_FIREBASE_API_KEY)
 *
 * The seeded data is time-relative: run the seed shortly before a demo.
 */
import fs from "fs";
import path from "path";
import {
  SEED_PREFIX,
  SEED_TEST_USERS,
  buildSeedAlerts,
  buildSeedEscalationLogs,
  buildSeedReports,
} from "./seed-data.mjs";

// Parse .env.local if present. Variables already set in the shell WIN over the file, so
// `$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID = "<dev project>"` can never be silently replaced by the
// project named in .env.local.
const envPath = path.resolve(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      const idx = trimmed.indexOf("=");
      if (idx === -1) continue;
      const key = trimmed.slice(0, idx).trim();
      if (process.env[key] === undefined) process.env[key] = trimmed.slice(idx + 1).trim();
    }
  }
}

const DRY_RUN = process.env.SEED_DRY_RUN === "yes";
const CREATE_USERS = process.env.SEED_CREATE_TEST_USERS === "yes";
const PROJECT_ID = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
const API_KEY = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || process.env.FIREBASE_API_KEY;

function stop(message) {
  console.error(message);
  process.exit(1);
}

if (!PROJECT_ID) stop("Missing NEXT_PUBLIC_FIREBASE_PROJECT_ID in environment or .env.local. Nothing was changed.");
if (process.env.SEED_CONFIRM_PROJECT !== PROJECT_ID) {
  stop(
    `Safety check failed: set SEED_CONFIRM_PROJECT=${PROJECT_ID} to confirm this is a DEVELOPMENT project. Nothing was changed.`,
  );
}

// Extra guard: the project named in .firebaserc is the real deployment project in this repository.
try {
  const rc = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), ".firebaserc"), "utf8"));
  const defaultProject = rc?.projects?.default;
  if (defaultProject && defaultProject === PROJECT_ID && process.env.SEED_ALLOW_DEFAULT_PROJECT !== "yes" && !DRY_RUN) {
    stop(
      `Refusing to seed "${PROJECT_ID}": it is the default project in .firebaserc (the real deployment). ` +
        "Use a separate development project. Nothing was changed.",
    );
  }
} catch {
  /* no readable .firebaserc: the typed confirmation above is the guard */
}

if (CREATE_USERS && !DRY_RUN) {
  const pw = process.env.SEED_TEST_PASSWORD;
  if (!pw || pw.length < 14) {
    stop("SEED_CREATE_TEST_USERS=yes needs SEED_TEST_PASSWORD (at least 14 characters). Nothing was changed.");
  }
  if (!API_KEY) stop("SEED_CREATE_TEST_USERS=yes needs NEXT_PUBLIC_FIREBASE_API_KEY. Nothing was changed.");
}

// OAuth access token from your own firebase-tools login (never printed)
let ACCESS_TOKEN = "";
if (!DRY_RUN) {
  const configPath = path.join(
    process.env.USERPROFILE || process.env.HOME || "",
    ".config",
    "configstore",
    "firebase-tools.json",
  );
  if (!fs.existsSync(configPath)) stop(`Could not find firebase-tools.json at: ${configPath}. Run "firebase login" first.`);
  ACCESS_TOKEN = JSON.parse(fs.readFileSync(configPath, "utf8")).tokens?.access_token ?? "";
  if (!ACCESS_TOKEN) stop("No access token found in firebase-tools.json. Run \"firebase login\" first.");
}

console.log(DRY_RUN ? "DRY RUN (nothing is written)." : "Seeding (create-only, nothing is overwritten).");
console.log("Firebase project:", PROJECT_ID);

// ---------------------------------------------------------------------------
// Firestore REST serializer
// ---------------------------------------------------------------------------
function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val) ? { integerValue: val.toString() } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) return { arrayValue: { values: val.map(toFirestoreValue) } };
  if (typeof val === "object") {
    const fields = {};
    for (const [k, v] of Object.entries(val)) if (v !== undefined) fields[k] = toFirestoreValue(v);
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function toFirestoreDoc(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) fields[k] = toFirestoreValue(v);
  return { fields };
}

const counts = { created: 0, skipped: 0 };

/** Create-only write: an existing document is skipped, never replaced. */
async function createOnly(collection, docId, data) {
  if (!docId.startsWith(`${SEED_PREFIX}-`)) {
    throw new Error(`Refusing to write ${collection}/${docId}: seed ids must start with "${SEED_PREFIX}-".`);
  }
  const payload = toFirestoreDoc(data);
  if (DRY_RUN) {
    console.log(`  would create ${collection}/${docId}`);
    counts.created += 1;
    return;
  }
  const url =
    `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/` +
    `${collection}?documentId=${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (res.status === 409) {
    console.log(`  skipped ${collection}/${docId} (already exists, left unchanged)`);
    counts.skipped += 1;
    return;
  }
  if (!res.ok) {
    throw new Error(`Failed to create ${collection}/${docId}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  }
  console.log(`  created ${collection}/${docId}`);
  counts.created += 1;
}

// ---------------------------------------------------------------------------
// Optional: NEW test accounts (off by default; existing accounts are never modified)
// ---------------------------------------------------------------------------
async function createTestUsersIfMissing() {
  console.log("\n--- Optional: test accounts (SEED_CREATE_TEST_USERS=yes) ---");
  if (DRY_RUN) {
    console.log("  dry run: Firebase Authentication is not contacted.");
    return;
  }
  for (const u of SEED_TEST_USERS) {
    const lookup = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:lookup`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email: [u.email] }),
    });
    const found = await lookup.json();
    if (found.users && found.users.length > 0) {
      console.log(`  ${u.email}: already exists, left completely unchanged`);
      continue;
    }
    const signUp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: u.email, password: process.env.SEED_TEST_PASSWORD, returnSecureToken: true }),
    });
    const created = await signUp.json();
    if (!signUp.ok) throw new Error(`Failed to create ${u.email}: HTTP ${signUp.status}`);
    const uid = created.localId;
    const update = await fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`, {
      method: "POST",
      headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ localId: uid, displayName: u.displayName, customAttributes: JSON.stringify({ role: u.role }) }),
    });
    if (!update.ok) throw new Error(`Failed to set the role for ${u.email}: HTTP ${update.status}`);
    const now = new Date();
    const profile = toFirestoreDoc({
      userId: uid,
      role: u.role,
      displayName: u.displayName,
      preferredLanguage: "en",
      fcmToken: null,
      createdAt: now,
      lastActiveAt: now,
    });
    const doc = await fetch(
      `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/users?documentId=${encodeURIComponent(uid)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${ACCESS_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      },
    );
    if (!doc.ok && doc.status !== 409) throw new Error(`Failed to create the profile for ${u.email}: HTTP ${doc.status}`);
    console.log(`  ${u.email}: created as "${u.role}" (new account)`);
  }
}

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------
async function runSeed() {
  const now = Date.now();

  if (CREATE_USERS) await createTestUsersIfMissing();
  else console.log("\nAuthentication accounts and users/{uid} documents are NOT touched (opt-in only).");

  console.log("\n--- Reports (8, simulated) ---");
  for (const r of buildSeedReports(now)) await createOnly("reports", r.reportId, r);

  console.log("\n--- Escalation log (2) ---");
  for (const e of buildSeedEscalationLogs(now)) await createOnly("escalationLog", e.logId, e);

  console.log("\n--- Alerts (3) and private audit records (3) ---");
  for (const { alert, audit } of buildSeedAlerts(now)) {
    await createOnly("alerts", alert.alertId, alert);
    await createOnly("alertAudit", audit.alertId, audit);
  }

  console.log(`\nDone. ${DRY_RUN ? "Would create" : "Created"}: ${counts.created}, skipped (already existed): ${counts.skipped}.`);
  console.log("Seeded data is time-relative and marked as demo data. Nothing was overwritten or deleted.");
}

runSeed().catch((err) => {
  console.error("Seeding failed:", err instanceof Error ? err.message : "unknown error");
  process.exit(1);
});
