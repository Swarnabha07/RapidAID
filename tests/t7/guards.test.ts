/**
 * T7 static guards: browser/server separation, privacy, no direct client writes, no FCM / push,
 * unchanged Firebase configuration and dependencies, honest wording, and route shape.
 *
 * NOTE for later tasks: the hash pins below freeze files T7 promised not to touch (rules,
 * indexes, firebase.json, the messaging service worker, messaging.ts, package files). A task
 * that deliberately changes one (for example T8's service worker) must update the pin together
 * with the change and say why.
 *
 * Pin history (T8): three pins were re-baselined to the real repository state, each for a
 * verified reason, and nothing else was loosened:
 *   - public/firebase-messaging-sw.js: formatting-only reflow plus the notification icon/badge
 *     changing from /logo.svg to /RapidAID logo.png (branding commit). The owner's
 *     `git diff 4966cee..HEAD` was reverse-applied and reproduces the previous pin exactly.
 *     No push functionality or Firebase configuration changed.
 *   - package.json / package-lock.json: Leaflet and @types/leaflet were added after T7.
 * T8 itself changes none of these three files (it adds no dependency and does not touch the
 * Firebase worker).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1");
const sha = (p: string) => createHash("sha256").update(read(p).replace(/\r\n/g, "\n")).digest("hex");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Browser-side T7 files: must never reach server-only code or write Firestore. */
const CLIENT_T7 = [
  ...walk("components/alerts"),
  "components/citizen/alert-bell.tsx",
  "components/citizen/alert-feed.tsx",
  "components/citizen/citizen-header.tsx",
  "components/responder/alert-panel.tsx",
  "components/responder/create-alert-dialog.tsx",
  "components/dashboard/dashboard-header.tsx",
  "components/rescue/rescue-header.tsx",
  "lib/firebase/alerts.ts",
  "lib/hooks/use-active-alerts.ts",
  "lib/utils/alert-client.ts",
  "lib/utils/alert-geo.ts",
  "lib/utils/alert-view.ts",
  "lib/utils/geo.ts",
  "lib/validation/alert.ts",
  "lib/constants/alert.ts",
  "lib/types/alert.ts",
];
const T7_SERVER = [
  "app/api/alerts/route.ts",
  "app/api/alerts/[id]/route.ts",
  "lib/server/alert-plan.ts",
  "lib/server/alert-public.ts",
  "lib/server/alert-store-admin.ts",
];
const ALL_T7 = [...CLIENT_T7.filter((f) => !/citizen-header|dashboard-header|rescue-header/.test(f)), ...T7_SERVER];
const ROUTES = ["app/api/alerts/route.ts", "app/api/alerts/[id]/route.ts"];

// ---- browser / server separation ------------------------------------------------------------

test("client alert code imports no server module, Admin SDK or server env", () => {
  const banned = ["lib/server/", "firebase-admin", "lib/firebase/admin", "node:crypto", "node:fs", "server-auth"];
  for (const file of CLIENT_T7) {
    const text = stripComments(read(file));
    for (const b of banned) {
      assert.ok(!text.includes(`"${b}`) && !text.includes(`/${b}`), `${file} must not import ${b}`);
    }
    assert.doesNotMatch(text, /process\.env\.(?!NEXT_PUBLIC_)/, `${file} must not read server env`);
  }
});

test("server alert modules never import browser-only Firebase or React", () => {
  for (const file of T7_SERVER) {
    const text = stripComments(read(file));
    assert.doesNotMatch(text, /from "firebase\/(?!app-check)|from "react"|"use client"/, file);
  }
});

test("the T6 geo helpers moved to lib/utils/geo.ts and the server module re-exports them", () => {
  const server = read("lib/server/geo-time.ts");
  assert.match(server, /from "@\/lib\/utils\/geo"/);
  assert.match(server, /export \{ haversineKm, isValidCoordinate \}/);
  assert.doesNotMatch(server, /function haversineKm|EARTH_RADIUS_KM|function isValidCoordinate/);
  assert.match(read("lib/utils/geo.ts"), /export function haversineKm/);
  assert.doesNotMatch(stripComments(read("lib/utils/geo.ts")), /^import /m, "geo.ts has no imports");
});

// ---- no direct client writes ------------------------------------------------------------------

test("client alert code cannot write Firestore and never touches alertAudit", () => {
  for (const file of CLIENT_T7) {
    const text = stripComments(read(file));
    assert.doesNotMatch(text, /\b(setDoc|addDoc|updateDoc|deleteDoc|writeBatch|runTransaction|increment|arrayUnion)\b/, `${file}: Firestore write API`);
    // The shared constants file only NAMES the collection; no other client file may mention it.
    if (file !== "lib/constants/alert.ts") {
      assert.doesNotMatch(text, /alertAudit|ALERT_AUDIT|AlertAuditRecord/, `${file}: the audit collection is server-only`);
    }
  }
  const listener = read("lib/firebase/alerts.ts");
  const imports = listener.slice(0, listener.indexOf('} from "firebase/firestore"'));
  assert.doesNotMatch(imports, /setDoc|addDoc|updateDoc|deleteDoc|writeBatch/);
  assert.match(listener, /fetch\(input, init\)/, "writes go through the API");
});

test("the listener uses the approved query", () => {
  const text = read("lib/firebase/alerts.ts");
  assert.match(text, /where\("expiresAt", ">", Timestamp\.now\(\)\)/);
  assert.match(text, /orderBy\("expiresAt", "asc"\)/);
  assert.match(text, /limit\(ALERT_LIST_LIMIT\)/);
  assert.match(text, /includeMetadataChanges: true/);
  assert.match(text, /fromCache: snapshot\.metadata\.fromCache/);
  assert.equal((text.match(/onSnapshot\(/g) ?? []).length, 1, "exactly one listener query, no fallback");
});

// ---- routes -----------------------------------------------------------------------------------

test("POST and PATCH authenticate as a responder BEFORE the body is read or parsed", () => {
  for (const file of ROUTES) {
    const text = read(file);
    const auth = text.indexOf("verifyResponderAuth(req)");
    assert.ok(auth > 0, `${file} calls verifyResponderAuth`);
    for (const reader of ["req.text(", "req.json(", "JSON.parse("]) {
      const at = text.indexOf(reader);
      assert.ok(at === -1 || auth < at, `${file}: auth must precede ${reader}`);
    }
  }
});

test("route shape: not cached by Next, methods, body limit, no client-controlled identity", () => {
  const collection = read("app/api/alerts/route.ts");
  const item = read("app/api/alerts/[id]/route.ts");
  for (const text of [collection, item]) {
    // The project enables Cache Components, which rejects the `dynamic` segment config; route
    // handlers are dynamic by default there (confirmed in the build's route table).
    assert.doesNotMatch(text, /export const (dynamic|revalidate|runtime)\b/);
    assert.doesNotMatch(text, /"use cache"/);
    assert.match(text, /ALERT_MAX_BODY_BYTES/);
    assert.doesNotMatch(text, /export (async )?function (PUT|DELETE|HEAD|OPTIONS)/);
  }
  assert.match(collection, /export async function POST/);
  assert.match(collection, /export async function GET/);
  assert.doesNotMatch(collection, /export (async )?function PATCH/);
  assert.match(item, /export async function PATCH/);
  assert.doesNotMatch(item, /export (async )?function (GET|POST)/);
  // identity and role come from the verified token only
  assert.match(collection, /user\.uid/);
  assert.match(collection, /role: user\.role/);
  assert.doesNotMatch(stripComments(collection + item), /body\.(uid|role|createdBy|issuedBy)|searchParams/);
  const consts = read("lib/constants/alert.ts");
  assert.match(consts, /ALERT_MAX_BODY_BYTES = 8 \* 1024/);
  assert.match(consts, /"public, s-maxage=30, stale-while-revalidate=60"/);
});

test("GET is unauthenticated, bounded, cached and uses the allowlist projection", () => {
  const route = read("app/api/alerts/route.ts");
  const get = route.slice(route.indexOf("export async function GET"));
  assert.doesNotMatch(get, /verifyAuthToken|verifyResponderAuth/, "GET stays public (D6)");
  assert.match(get, /listPublicAlerts\(Date\.now\(\)\)/);
  assert.match(get, /Cache-Control": ALERT_GET_CACHE_CONTROL/);
  assert.doesNotMatch(get, /\.\.\.|\.data\(\)/, "no raw document spreading in the route");

  const store = stripComments(read("lib/server/alert-store-admin.ts"));
  const list = store.slice(store.indexOf("export async function listPublicAlerts"), store.indexOf("export type CancelAlertOutcome"));
  assert.match(list, /where\("expiresAt", ">", Timestamp\.fromMillis\(nowMs\)\)/);
  assert.match(list, /orderBy\("expiresAt", "asc"\)/);
  assert.match(list, /limit\(ALERT_LIST_LIMIT\)/);
  assert.match(list, /toPublicAlerts\(/);
  assert.doesNotMatch(list, /return snap\.docs|return .*\.data\(\)/, "documents are never returned raw");
});

test("the public projection is an explicit allowlist (no spread, no raw data)", () => {
  const text = stripComments(read("lib/server/alert-public.ts"));
  assert.doesNotMatch(text, /\.\.\.(data|doc|d|snap)\b/);
  assert.doesNotMatch(text, /createdBy|uid/i, "the projection never even names creator fields");
  assert.doesNotMatch(text, /Object\.assign|structuredClone/);
});

test("API errors are generic: err.message is never returned or logged", () => {
  for (const file of [...ROUTES, "lib/server/alert-store-admin.ts"]) {
    const text = stripComments(read(file));
    assert.doesNotMatch(text, /\berr(or)?\.message\b/, `${file}: err.message`);
    assert.doesNotMatch(text, /: any\b|as any\b/, `${file}: any`);
    for (const line of text.split("\n").filter((l) => /console\./.test(l))) {
      assert.match(line, /err instanceof Error \? err\.name : "unknown"/, `${file}: logs only the error name: ${line.trim()}`);
    }
  }
  // the lines above prove: no log statement carries alert content or a user identity
  for (const file of ROUTES) assert.doesNotMatch(read(file), /console\.log/);
});

test("the public document is built without creator fields; the audit record is separate", () => {
  const text = read("lib/server/alert-plan.ts");
  const publicBlock = text.slice(text.indexOf("publicDoc: {"), text.indexOf("auditDoc: {"));
  assert.doesNotMatch(publicBlock, /createdBy|uid|actor\.name/);
  assert.match(publicBlock, /active: true/);
  assert.match(publicBlock, /issuedBy: issuerLabelForRole\(actor\.role\)/);
  const store = read("lib/server/alert-store-admin.ts");
  assert.match(store, /batch\.create\(adminDb\.collection\(ALERT_COLLECTION\)/);
  assert.match(store, /batch\.create\(adminDb\.collection\(ALERT_AUDIT_COLLECTION\)/);
  assert.match(store, /await batch\.commit\(\)/);
  assert.match(store, /runTransaction/);
  const cancelPublic = store.slice(store.indexOf("tx.update(alertRef"), store.indexOf("tx.set("));
  assert.doesNotMatch(cancelPublic, /cancelledBy|uid|name/i, "the public update carries only active: false");
  assert.equal(readFileSync("lib/constants/alert.ts", "utf8").includes('"alertAudit"'), true);
});

// ---- Firebase config / dependencies unchanged -------------------------------------------------

const PINNED: Record<string, string> = {
  "firestore.rules": "34fe3a5650e482ce9a295235f4ee9df92432dbee6ed9e7286cf1b9c24f3579ea",
  "firestore.indexes.json": "a8dbc30fdf48acd9f1f5b9bb92a45ac7aaebced089cc91474d2444d4e80a16b4",
  "firebase.json": "86ef3eeab95a58f36b13c12dd5103119843dc40c0f404e1a902091b4f07bcdf5",
  // T8 re-pin: branding icon swap + formatting only (see the pin history above).
  "public/firebase-messaging-sw.js": "8fd48ccbd12a0eb64fca911b10963341e54ac7fd2e1956052078f22dbf336fbc",
  "lib/firebase/messaging.ts": "b42326edf2387d50265d39006c8e3f0de838e1675a3c6f6f6fd6cef5d0308ca6",
  "lib/firebase/config.ts": "7fa3484aeeb6a9cda8dc6cb25b272566eeece570c3418b34450cd9afa74787d0",
  // T8 re-pin: Leaflet + @types/leaflet were added after T7 (see the pin history above).
  "package.json": "899f989930ffe115540886185ecd09622d149cac2cbfcd6a50234dee05bb0506",
  "package-lock.json": "54e423a5d33e22f3690ec59359bbd230a1f426240fe34d258913b28f63e54fa8",
  ".firebaserc": "8fc35d807dd50a5efdf630a745b189309f28e6aa4de4b6866b340711a4f2333f",
};

test("rules, indexes, firebase.json, the messaging service worker, messaging.ts and dependencies are unchanged by T7", () => {
  for (const [file, hash] of Object.entries(PINNED)) assert.equal(sha(file), hash, `${file} changed`);
});

test("rules: alerts stay read-only for clients; no rule for alertAudit (default deny)", () => {
  const rules = read("firestore.rules");
  assert.match(rules, /match \/alerts\/\{alertId\} \{\s*allow read: if isSignedIn\(\);\s*allow create, update, delete: if false;/);
  assert.doesNotMatch(rules, /alertAudit|pushSubscriptions/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
});

test("indexes: the single-field expiresAt override serves the alert query; no new index", () => {
  const idx = JSON.parse(read("firestore.indexes.json")) as {
    indexes: Array<{ collectionGroup: string }>;
    fieldOverrides: Array<{ collectionGroup: string; fieldPath: string }>;
  };
  assert.ok(idx.fieldOverrides.some((o) => o.collectionGroup === "alerts" && o.fieldPath === "expiresAt"));
  assert.ok(!idx.indexes.some((i) => i.collectionGroup === "alerts"), "no composite alerts index");
});

test("dependencies are exactly the approved set (pre-T7 plus Leaflet from the map work); T8 adds none", () => {
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), [
    "class-variance-authority",
    "clsx",
    "firebase",
    "firebase-admin",
    "leaflet",
    "lucide-react",
    "next",
    "react",
    "react-dom",
    "tailwind-merge",
  ]);
  assert.equal(existsSync("functions"), false);
  assert.equal(existsSync("vercel.json"), false);
});

test(".env.example has the pre-T7 variables only: placeholders, no VAPID / FCM / push variables", () => {
  const env = read(".env.example");
  assert.doesNotMatch(env, /VAPID|FCM|PUSH/i);
  const keys = (env.match(/^[A-Z_]+(?==)/gm) ?? []).sort();
  assert.deepEqual(keys, [
    "FIREBASE_CLIENT_EMAIL",
    "FIREBASE_PRIVATE_KEY",
    "FIREBASE_SERVICE_ACCOUNT_KEY",
    "NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY",
    "NEXT_PUBLIC_FIREBASE_API_KEY",
    "NEXT_PUBLIC_FIREBASE_APP_ID",
    "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
    "NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID",
    "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
    "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
    "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
    "NEXT_PUBLIC_GEMINI_MODEL",
  ]);
  assert.match(env, /^# CRON_SECRET=$/m);
});

// ---- M5 / FCM stays out -----------------------------------------------------------------------

test("no FCM, push, VAPID, subscription or service-worker code in any T7 file", () => {
  const banned =
    /firebase\/messaging|firebase-admin\/messaging|getMessaging|adminMessaging|getToken\(messaging|sendEachForMulticast|sendMulticast|VAPID|pushSubscriptions|pushManager|Notification\.requestPermission|navigator\.serviceWorker|registerServiceWorker|fcmToken|\bFCM\b/;
  for (const file of ALL_T7) assert.doesNotMatch(stripComments(read(file)), banned, file);
  for (const file of ["components/citizen/citizen-header.tsx", "components/dashboard/dashboard-header.tsx", "components/rescue/rescue-header.tsx", "app/(user)/home/page.tsx"]) {
    assert.doesNotMatch(stripComments(read(file)), banned, file);
  }
});

test("no push route or subscription route exists, and the only public scripts are the Firebase worker and the T8 shell worker", () => {
  const apiFiles = walk("app/api").map((f) => f.replace(/\\/g, "/"));
  assert.ok(!apiFiles.some((f) => /push|subscri|fcm|notif/i.test(f)), "no push-related API route");
  assert.deepEqual(
    apiFiles.sort(),
    [
      "app/api/alerts/[id]/route.ts",
      "app/api/alerts/route.ts",
      "app/api/auth/role/route.ts",
      "app/api/reports/[id]/duplicate/route.ts",
      "app/api/reports/[id]/route.ts",
      "app/api/reports/route.ts",
      "app/api/system/sweep/route.ts",
    ],
  );
  const publicFiles = readdirSync("public").sort();
  assert.ok(publicFiles.includes("firebase-messaging-sw.js"));
  const scripts = publicFiles.filter((f) => /\.(js|mjs|cjs)$/.test(f));
  assert.deepEqual(scripts, ["firebase-messaging-sw.js", "sw.js"], "only the Firebase worker and the T8 shell worker");
});

// ---- UI: truthfulness, no fake data, no storage, no automatic location ------------------------

const T7_UI = [
  ...walk("components/alerts"),
  "components/citizen/alert-bell.tsx",
  "components/citizen/alert-feed.tsx",
  "components/responder/alert-panel.tsx",
  "components/responder/create-alert-dialog.tsx",
  "lib/utils/alert-view.ts",
];

test("alert UI never claims delivery, notification or reads, and has no sample data", () => {
  const claims = [
    /\b(were|was|been|are|is)\s+(notified|delivered|pushed)\b/i,
    /\bnotified\s+(\d|all|every|users|people)/i,
    /\bdelivered\s+to\b/i,
    /\bdevices?\s+(received|reached|notified)/i,
    /\bpush notifications?\s+(were |was )?sent\b/i,
    /\bunread\b/i,
    /\bsent to \d/i,
  ];
  const fake = /lorem|sample alert|mock|dummy|fake|placeholder alert|Riverton|Maya Chen|\bINCIDENTS\b/i;
  for (const file of T7_UI) {
    const text = stripComments(read(file));
    for (const c of claims) assert.doesNotMatch(text, c, `${file}: ${c}`);
    assert.doesNotMatch(text, fake, `${file}: sample data`);
    assert.doesNotMatch(text, /dangerouslySetInnerHTML|innerHTML|__html/, `${file}: unsafe HTML`);
  }
  const dialog = read("components/responder/create-alert-dialog.tsx");
  assert.match(dialog, /does not send push notifications or messages to devices/);
  assert.match(dialog, /cannot be edited after it is\s+published/);
  assert.match(dialog, /every signed-in user can read this public alert/);
  assert.match(dialog, /no private or sensitive personal information/);
  assert.match(read("components/responder/alert-panel.tsx"), /Published to the alert feed\./);
});

test("no browser storage in alert code (including the responder alert UI)", () => {
  for (const file of [...ALL_T7, ...CLIENT_T7]) {
    assert.doesNotMatch(stripComments(read(file)), /localStorage|sessionStorage|indexedDB/, file);
  }
});

test("location is never requested automatically: only inside click handlers, no effects", () => {
  for (const file of ["components/citizen/alert-feed.tsx", "components/responder/create-alert-dialog.tsx"]) {
    const text = stripComments(read(file));
    assert.doesNotMatch(text, /useEffect|useLayoutEffect/, `${file}: no effects`);
    assert.doesNotMatch(text, /navigator\.geolocation|watchPosition/, `${file}: geolocation only via the helper`);
    const calls = text.match(/getCurrentLocation\(\)/g) ?? [];
    assert.equal(calls.length, 1, `${file}: exactly one explicit call`);
  }
  assert.match(read("components/citizen/alert-feed.tsx"), /onClick=\{point \? \(\) => setPoint\(null\) : showDistance\}/);
  assert.match(read("components/responder/create-alert-dialog.tsx"), /onClick=\{useMyLocation\}/);
});

test("the feed never filters alerts by location", () => {
  const feed = stripComments(read("components/citizen/alert-feed.tsx"));
  assert.doesNotMatch(feed, /\.filter\(/);
  assert.doesNotMatch(feed, /isWithinAlert/);
  assert.match(feed, /alerts\.alerts\.slice\(0, COLLAPSED_COUNT\)/);
});

test("the citizen header has no unconditional red dot and no dead bell", () => {
  const header = read("components/citizen/citizen-header.tsx");
  assert.doesNotMatch(header.replace(/AlertBell/g, ""), /Bell/);
  assert.doesNotMatch(header, /aria-label="Notifications"/);
  assert.doesNotMatch(header, /absolute right-2 top-2/);
  assert.match(header, /<AlertBell summary=\{alertSummary\} \/>/);
  const bell = read("components/citizen/alert-bell.tsx");
  assert.match(bell, /const showBadge = summary\.loaded && summary\.count > 0/);
  assert.match(bell, /\{showBadge && \(/);
  assert.match(bell, /aria-label=\{bellLabel\(summary\)\}/);
  assert.match(bell, /<button\s+type="button"/);
});

test("responder headers use the real bell; the disabled notification buttons are gone", () => {
  for (const file of ["components/dashboard/dashboard-header.tsx", "components/rescue/rescue-header.tsx"]) {
    const text = read(file);
    assert.doesNotMatch(text, /Notifications \(not available yet\)/);
    assert.match(text, /<ResponderAlertBell summary=\{alertSummary\} \/>/);
  }
});

test("integration: home feed sits under the header and above the SOS card; both dashboards have the panel", () => {
  const home = read("app/(user)/home/page.tsx");
  const header = home.indexOf("<CitizenHeader");
  const feed = home.indexOf("<AlertFeed");
  const sos = home.indexOf("<EmergencyCtaCard");
  assert.ok(header > 0 && header < feed && feed < sos, "header < feed < SOS card");
  assert.ok(home.indexOf("<QuickStartSection") > sos, "SOS card stays first of the action area");
  for (const [file, anchor] of [
    ["components/dashboard/medical-dashboard.tsx", "<OperationsOverview"],
    ["components/rescue/rescue-dashboard.tsx", "<OperationsStats"],
  ]) {
    const text = read(file);
    assert.match(text, /<AlertPanel alerts=\{alerts\} online=\{online\} \/>/, file);
    assert.ok(text.indexOf("<AlertPanel") < text.indexOf(anchor), file);
    assert.match(text, /useActiveAlerts\(\)/);
  }
});

test("critical alerts use role=alert and every responder can publish at any severity", () => {
  assert.match(read("components/alerts/alert-card.tsx"), /role=\{alert\.severity === "critical" \? "alert" : undefined\}/);
  const dialog = read("components/responder/create-alert-dialog.tsx");
  assert.match(dialog, /ALERT_SEVERITIES\.map/);
  const route = read("app/api/alerts/route.ts");
  assert.doesNotMatch(stripComments(route), /severity\s*===\s*"critical"|role\s*===\s*"admin"|role\s*!==|isAdmin/, "no severity or role restriction beyond responder");
  const plan = stripComments(read("lib/server/alert-plan.ts"));
  assert.doesNotMatch(plan, /role\s*===\s*"(admin|medical|rescue)"/);
});

// ---- housekeeping -----------------------------------------------------------------------------

test("T7 and T8 handoffs retired, post-T8 handoff and context section present; FCM recorded as deferred", () => {
  assert.equal(existsSync("T7_HANDOFF.md"), false, "T7_HANDOFF.md is retired");
  assert.equal(existsSync("T8_HANDOFF.md"), false, "T8_HANDOFF.md is retired (replaced by POST_T8_HANDOFF.md)");
  assert.equal(existsSync("POST_T8_HANDOFF.md"), true);
  const context = read("AGENT_IMPLEMENTATION_CONTEXT.md");
  assert.match(context, /^## 22\. T7/m);
  assert.match(context, /M5[^\n]*(deferred|excluded)/i);
  const handoff = read("POST_T8_HANDOFF.md");
  assert.match(handoff, /FCM[^\n]*(excluded|not implemented|deferred)/i);
});
