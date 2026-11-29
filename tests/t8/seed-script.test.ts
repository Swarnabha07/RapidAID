/**
 * T8 - EXECUTES scripts/seed-firestore.mjs as a child process against a mocked fetch, in a
 * temporary working directory with a fake HOME, so no real project, token or .env.local can be
 * involved. Proves: create-only writes, no overwrite/delete, accounts untouched by default,
 * safety guards, and that secrets are never printed.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const SCRIPT = resolve("scripts/seed-firestore.mjs");
const MOCK = pathToFileURL(resolve("tests/t8/helpers/mock-fetch.mjs")).href;
const TOKEN = "fake-token-for-tests";
const PASSWORD = "fake-password-for-tests-123";

interface Call { url: string; method: string; authorization: string | null; bodyHasToken: boolean }

function run(extra: Record<string, string | undefined> = {}, opts: { token?: boolean; envFile?: string } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "t8-seed-"));
  writeFileSync(join(dir, ".firebaserc"), JSON.stringify({ projects: { default: "prod-like-project" } }));
  if (opts.envFile !== undefined) writeFileSync(join(dir, ".env.local"), opts.envFile);
  const home = join(dir, "home");
  mkdirSync(join(home, ".config", "configstore"), { recursive: true });
  if (opts.token !== false) {
    writeFileSync(join(home, ".config", "configstore", "firebase-tools.json"), JSON.stringify({ tokens: { access_token: TOKEN } }));
  }
  const log = join(dir, "calls.log");
  writeFileSync(log, "");
  const r = spawnSync(process.execPath, ["--import", MOCK, SCRIPT], {
    cwd: dir,
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      PATH: process.env.PATH ?? "",
      // Windows: Node needs SystemRoot to start reliably with a minimal environment.
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
      HOME: home,
      USERPROFILE: home,
      MOCK_FETCH_LOG: log,
      NEXT_PUBLIC_FIREBASE_PROJECT_ID: "dev-project-test",
      SEED_CONFIRM_PROJECT: "dev-project-test",
      ...extra,
    },
  });
  const calls: Call[] = existsSync(log)
    ? readFileSync(log, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Call)
    : [];
  return { code: r.status, out: `${r.stdout}\n${r.stderr}`, calls };
}

const docPath = (c: Call) => c.url.match(/documents\/([^?]+)\?documentId=(.+)$/);

test("default run: 16 create-only POSTs, only seed- ids, no auth calls, no overwrite or delete", () => {
  const { code, calls, out } = run();
  assert.equal(code, 0, out);
  assert.equal(calls.length, 16);
  for (const c of calls) {
    assert.equal(c.method, "POST", c.url);
    const m = docPath(c);
    assert.ok(m, c.url);
    assert.ok(decodeURIComponent(m![2]).startsWith("seed-"), c.url);
    assert.ok(c.url.startsWith("https://firestore.googleapis.com/"));
    assert.equal(c.bodyHasToken, false);
  }
  const collections = calls.map((c) => docPath(c)![1]);
  assert.deepEqual(
    [...new Set(collections)].sort(),
    ["alertAudit", "alerts", "escalationLog", "reports"],
  );
  assert.equal(collections.filter((c) => c === "reports").length, 8);
  assert.equal(collections.filter((c) => c === "escalationLog").length, 2);
  assert.equal(collections.filter((c) => c === "alerts").length, 3);
  assert.equal(collections.filter((c) => c === "alertAudit").length, 3);
  assert.ok(!collections.some((c) => /users|resources/.test(c)));
  assert.ok(!calls.some((c) => /identitytoolkit|accounts:/.test(c.url)), "authentication is never contacted by default");
  assert.match(out, /NOT touched/);
});

test("default run: the access token is sent only as a bearer header and never printed", () => {
  const { out, calls } = run();
  assert.ok(!out.includes(TOKEN));
  assert.ok(calls.every((c) => c.authorization === "Bearer <redacted>"));
});

test("existing documents are skipped and left unchanged, never retried or replaced", () => {
  const { code, calls, out } = run({ MOCK_EXISTING: "seed-rep-med-001,seed-alert-002" });
  assert.equal(code, 0, out);
  assert.equal(calls.length, 16, "one attempt per document, no retry, no replace");
  assert.ok(calls.every((c) => c.method === "POST"));
  assert.match(out, /skipped reports\/seed-rep-med-001 \(already exists, left unchanged\)/);
  assert.match(out, /skipped alerts\/seed-alert-002/);
  assert.match(out, /Created: 13, skipped \(already existed\): 3/);
});

test("a server error stops the run with exit 1 and a safe message", () => {
  const { code, out } = run({ MOCK_FAIL: "yes" });
  assert.equal(code, 1);
  assert.match(out, /Seeding failed/);
  assert.ok(!out.includes(TOKEN));
});

test("dry run needs no login, writes nothing and contacts nothing", () => {
  const { code, calls, out } = run({ SEED_DRY_RUN: "yes" }, { token: false });
  assert.equal(code, 0, out);
  assert.equal(calls.length, 0);
  assert.match(out, /DRY RUN/);
  assert.match(out, /Would create: 16/);
});

test("safety guards: no confirmation, wrong confirmation, or the .firebaserc default project all stop before any call", () => {
  for (const extra of [
    { SEED_CONFIRM_PROJECT: "" },
    { SEED_CONFIRM_PROJECT: "something-else" },
    { NEXT_PUBLIC_FIREBASE_PROJECT_ID: "prod-like-project", SEED_CONFIRM_PROJECT: "prod-like-project" },
  ]) {
    const { code, calls, out } = run(extra);
    assert.equal(code, 1, JSON.stringify(extra));
    assert.equal(calls.length, 0);
    assert.match(out, /Nothing was changed/);
  }
  const allowed = run({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "prod-like-project", SEED_CONFIRM_PROJECT: "prod-like-project", SEED_ALLOW_DEFAULT_PROJECT: "yes" });
  assert.equal(allowed.code, 0, "the explicit override is the only way past the default-project guard");
});

test(".env.local never overrides shell variables (a dev-project run cannot be redirected to the real project)", () => {
  const envFile = "NEXT_PUBLIC_FIREBASE_PROJECT_ID=prod-like-project\nSEED_CONFIRM_PROJECT=prod-like-project\n";
  // shell says dev project: the file's real-project values must be ignored
  const dev = run({}, { envFile });
  assert.equal(dev.code, 0, dev.out);
  assert.match(dev.out, /Firebase project: dev-project-test/);
  assert.equal(dev.calls.length, 16);
  // an EMPTY shell value is kept as empty (not replaced by the file) and stops the run before any call
  const dir2 = run({ NEXT_PUBLIC_FIREBASE_PROJECT_ID: "", SEED_CONFIRM_PROJECT: "" }, { envFile });
  assert.equal(dir2.calls.length, 0);
});

test("missing firebase login fails before any call", () => {
  const { code, calls, out } = run({}, { token: false });
  assert.equal(code, 1);
  assert.equal(calls.length, 0);
  assert.match(out, /firebase login/);
});

test("opting in to accounts needs a long password and an API key, and fails before any call otherwise", () => {
  for (const extra of [
    { SEED_CREATE_TEST_USERS: "yes" },
    { SEED_CREATE_TEST_USERS: "yes", SEED_TEST_PASSWORD: "short" },
    { SEED_CREATE_TEST_USERS: "yes", SEED_TEST_PASSWORD: PASSWORD },
  ]) {
    const { code, calls, out } = run(extra);
    assert.equal(code, 1, JSON.stringify(extra));
    assert.equal(calls.length, 0);
    assert.ok(!out.includes(PASSWORD));
  }
});

test("opted in: an account that already exists is left completely unchanged (no sign-up, update or profile write)", () => {
  const { code, calls, out } = run({
    SEED_CREATE_TEST_USERS: "yes",
    SEED_TEST_PASSWORD: PASSWORD,
    NEXT_PUBLIC_FIREBASE_API_KEY: "fake-api-key",
    MOCK_USERS_EXIST: "yes",
  });
  assert.equal(code, 0, out);
  assert.equal(calls.filter((c) => /accounts:lookup/.test(c.url)).length, 4);
  assert.equal(calls.filter((c) => /accounts:signUp|accounts:update/.test(c.url)).length, 0);
  assert.equal(calls.filter((c) => /documents\/users/.test(c.url)).length, 0);
  assert.match(out, /already exists, left completely unchanged/);
  assert.ok(!out.includes(PASSWORD));
  assert.ok(calls.every((c) => !c.bodyHasToken));
});

test("opted in: only NEW accounts are created, with a create-only profile write", () => {
  const { code, calls, out } = run({
    SEED_CREATE_TEST_USERS: "yes",
    SEED_TEST_PASSWORD: PASSWORD,
    NEXT_PUBLIC_FIREBASE_API_KEY: "fake-api-key",
  });
  assert.equal(code, 0, out);
  assert.equal(calls.filter((c) => /accounts:signUp/.test(c.url)).length, 4);
  const profiles = calls.filter((c) => /documents\/users\?documentId=/.test(c.url));
  assert.equal(profiles.length, 4);
  assert.ok(profiles.every((c) => c.method === "POST"));
  assert.ok(!out.includes(PASSWORD));
});

test("static: the seed script has no overwrite, delete, resources or external-media code", () => {
  const src = readFileSync("scripts/seed-firestore.mjs", "utf8") + readFileSync("scripts/seed-data.mjs", "utf8");
  assert.doesNotMatch(src, /"PATCH"|"PUT"|"DELETE"|updateMask|currentDocument/);
  assert.doesNotMatch(src, /resources/);
  assert.doesNotMatch(src, /unsplash|images\.|mediaUrl: "http/i);
  assert.doesNotMatch(src, /console\.(log|error)\([^)]*(ACCESS_TOKEN|PASSWORD|SEED_TEST_PASSWORD)/);
  assert.match(src, /documentId=/);
});
