import test from "node:test";
import assert from "node:assert/strict";
import { bearerFrom, cronSecretStatus, decideSweepAuth, looksLikeJwt, secretsMatch } from "@/lib/server/sweep-auth";

const SECRET = "a".repeat(40);
const JWT = "eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiIxIn0.c2ln";

test("CRON_SECRET must be present and at least 32 characters", () => {
  assert.equal(cronSecretStatus(undefined), "missing");
  assert.equal(cronSecretStatus(null), "missing");
  assert.equal(cronSecretStatus(""), "missing");
  assert.equal(cronSecretStatus("   "), "missing");
  assert.equal(cronSecretStatus("x".repeat(31)), "too_short");
  assert.equal(cronSecretStatus("x".repeat(32)), "ok");
  // whitespace padding cannot be used to reach the minimum
  assert.equal(cronSecretStatus(" " + "x".repeat(30) + " "), "too_short");
});

test("fails closed: no secret or a short secret disables the route for EVERY caller", () => {
  for (const secret of [undefined, "", "short", "y".repeat(31)]) {
    assert.equal(decideSweepAuth(`Bearer ${secret ?? "whatever"}`, secret).kind, "not_configured");
    assert.equal(decideSweepAuth(`Bearer ${JWT}`, secret).kind, "not_configured");
    assert.equal(decideSweepAuth(null, secret).kind, "not_configured");
  }
});

test("a correct secret is the cron path; a wrong or missing one is not", () => {
  assert.equal(decideSweepAuth(`Bearer ${SECRET}`, SECRET).kind, "cron");
  assert.equal(decideSweepAuth(`Bearer ${SECRET} `, SECRET).kind, "cron");
  assert.equal(decideSweepAuth(`Bearer ${"b".repeat(40)}`, SECRET).kind, "unauthorized");
  assert.equal(decideSweepAuth(`Bearer ${SECRET}x`, SECRET).kind, "unauthorized");
  assert.equal(decideSweepAuth(null, SECRET).kind, "unauthorized");
  assert.equal(decideSweepAuth("Basic abc", SECRET).kind, "unauthorized");
  assert.equal(decideSweepAuth("Bearer ", SECRET).kind, "unauthorized");
  assert.equal(decideSweepAuth(SECRET, SECRET).kind, "unauthorized");
});

test("a JWT-shaped bearer goes to the responder-token path; other strings are rejected", () => {
  const d = decideSweepAuth(`Bearer ${JWT}`, SECRET);
  assert.deepEqual(d, { kind: "responder_token", token: JWT });
  assert.equal(decideSweepAuth("Bearer not-a-jwt", SECRET).kind, "unauthorized");
});

test("constant-time comparison handles unequal lengths and empty strings", () => {
  assert.equal(secretsMatch("a", "abcdef"), false);
  assert.equal(secretsMatch("", "abcdef"), false);
  assert.equal(secretsMatch("same-secret", "same-secret"), true);
  assert.equal(looksLikeJwt("a.b.c"), true);
  assert.equal(looksLikeJwt("a.b"), false);
  assert.equal(bearerFrom("Bearer  tok "), "tok");
});
