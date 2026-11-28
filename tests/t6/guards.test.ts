/** T6 static guards: client/server separation, secrets, logging, rules/indexes and route shape. */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8");
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

const CLIENT = [
  ...walk("components"),
  ...walk("lib/hooks"),
  ...walk("lib/utils"),
  "lib/firebase/firestore.ts",
  "lib/types/report.ts",
  "lib/types/incident.ts",
  "lib/types/rescue.ts",
];
const SERVER_ONLY = ["lib/server/sweep-runner", "lib/server/sweep-store-admin", "lib/server/sweep-auth", "lib/server/dedupe", "lib/server/escalation", "lib/server/duplicate-review", "lib/server/sweep-lease", "firebase-admin", "lib/firebase/admin", "node:crypto"];

test("no client code imports server-only modules, the Admin SDK or the cron secret", () => {
  for (const file of CLIENT) {
    const text = read(file).replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1"); // ignore comments
    for (const banned of SERVER_ONLY) {
      assert.ok(!text.includes(`"${banned}`) && !text.includes(`/${banned}"`), `${file} must not import ${banned}`);
    }
    assert.doesNotMatch(text, /CRON_SECRET|process\.env\.(?!NEXT_PUBLIC_)/, `${file} must not touch server env`);
  }
});

test("automation is server-side: the browser only asks the sweep route and never writes reports", () => {
  const hook = read("lib/hooks/use-sweep-backup.ts");
  assert.match(hook, /requestSweep/);
  assert.doesNotMatch(hook, /escalate|updateDoc|setDoc|planAutoEscalation|runSweep/);
  const client = read("lib/utils/sweep-client.ts");
  assert.match(client, /\/api\/system\/sweep/);
  assert.match(client, /method: "POST"/);
  for (const file of CLIENT) {
    if (file === "lib/firebase/firestore.ts") continue;
    assert.doesNotMatch(read(file), /updateDoc\(|runTransaction\(|writeBatch\(/, `${file}: responder UI must not write Firestore`);
  }
});

test("the sweep route is POST-only, authenticates before running, never logs report content", () => {
  const route = read("app/api/system/sweep/route.ts");
  assert.match(route, /export async function POST/);
  assert.doesNotMatch(route, /export (async )?function (GET|PUT|PATCH|DELETE|HEAD|OPTIONS)/);
  assert.ok(route.indexOf("decideSweepAuth") < route.indexOf("runSweep("), "authentication must precede the run");
  assert.match(route, /status: result\.ok \? 200 : 500/);
  assert.match(route, /Cache-Control/);
  assert.doesNotMatch(route, /NEXT_PUBLIC_CRON|console\.(log|info)/);
  for (const file of ["app/api/system/sweep/route.ts", "app/api/reports/[id]/duplicate/route.ts", ...walk("lib/server").filter((f) => /sweep|dedupe|escalation|duplicate-review/.test(f))]) {
    const text = read(file);
    for (const line of text.split("\n").filter((l) => /console\./.test(l))) {
      assert.doesNotMatch(line, /description|address|location|translated|reportedInjuries|\.data\(|report\b[,)]/, `${file}: logging report content: ${line.trim()}`);
      // Naming the variable in a message is fine; interpolating or passing a credential is not.
      assert.doesNotMatch(line, /\$\{[^}]*(secret|token|authorization|header)[^}]*\}|,\s*(secret|token|authorization|req\.headers)/i, `${file}: logging a credential: ${line.trim()}`);
    }
  }
});

test("the duplicate route requires a responder and uses the planner (no raw client fields)", () => {
  const route = read("app/api/reports/[id]/duplicate/route.ts");
  assert.match(route, /verifyResponderAuth/);
  assert.match(route, /export async function POST/);
  assert.match(route, /planDuplicateReview/);
  assert.match(route, /resolveConfirmPrimaryId/);
  assert.doesNotMatch(route.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, "$1"), /peopleAffected/);
});

test("peopleAffected is never written by any T6 server module", () => {
  for (const f of ["lib/server/dedupe.ts", "lib/server/escalation.ts", "lib/server/sweep-runner.ts", "lib/server/duplicate-review.ts"]) {
    assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""), /peopleAffected/, f);
  }
});

test("Firestore rules are untouched by T6: still deny `system`, still no client writes to reports/escalationLog", () => {
  const rules = read("firestore.rules");
  assert.doesNotMatch(rules, /match \/system/);
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rules, /match \/escalationLog\/\{logId\} \{\s*allow read: if isResponder\(\);\s*allow write: if false;/);
  assert.match(rules, /allow update, delete: if false;/);
});

test("the escalation index exists and the sweep query matches it", () => {
  const idx = JSON.parse(read("firestore.indexes.json")) as { indexes: Array<{ fields: Array<{ fieldPath: string; order: string }> }> };
  const wanted = idx.indexes.find((i) => i.fields.map((f) => f.fieldPath).join() === "status,escalated,urgency,createdAt");
  assert.ok(wanted);
  assert.deepEqual(wanted.fields.map((f) => f.order), ["ASCENDING", "ASCENDING", "ASCENDING", "ASCENDING"]);
  const store = read("lib/server/sweep-store-admin.ts");
  for (const frag of ['where("status", "==", "received")', 'where("escalated", "==", false)', 'where("urgency", "==", urgency)', 'where("createdAt", "<="']) {
    assert.ok(store.includes(frag), `missing ${frag}`);
  }
});

test("no fallback query for escalation: the runner reports a missing index instead", () => {
  const runner = read("lib/server/sweep-runner.ts");
  assert.match(runner, /escalation_index_missing/);
  const section = runner.slice(runner.indexOf("export async function runEscalationPass"), runner.indexOf("// The sweep"));
  assert.equal((section.match(/queryEscalationDue\(/g) ?? []).length, 1, "exactly one escalation query path");
});

test("CRON_SECRET is documented as server-only and has no committed value; no new dependencies or functions", () => {
  const env = read(".env.example");
  assert.match(env, /^# CRON_SECRET=$/m);
  assert.doesNotMatch(env, /NEXT_PUBLIC_CRON/);
  const pkg = JSON.parse(read("package.json")) as { dependencies: Record<string, string> };
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ["class-variance-authority", "clsx", "firebase", "firebase-admin", "leaflet", "lucide-react", "next", "react", "react-dom", "tailwind-merge"]);
  assert.equal(existsSync("functions"), false, "no Cloud Functions");
  assert.equal(existsSync("vercel.json"), false, "no Vercel cron (Hobby)");
});

test("manual escalation records its type; the responder path is unchanged otherwise", () => {
  const text = read("lib/server/report-security.ts");
  assert.match(text, /fields\.escalationType = "manual"/);
  assert.doesNotMatch(text, /system_timeout|planAutoEscalation/);
});

test("the sweep never uses a client-supplied time or body", () => {
  const route = read("app/api/system/sweep/route.ts");
  assert.doesNotMatch(route, /req\.json\(|searchParams|req\.nextUrl/);
});
