import test from "node:test";
import assert from "node:assert/strict";
import { alertIdFor, issuerLabelForRole, planCancelAlert, planCreateAlert } from "@/lib/server/alert-plan";
import { validateNewAlert } from "@/lib/validation/alert";
import { ALERT_DURATION_MS } from "@/lib/constants/alert";
import { ACTOR, HOUR, NOW, body } from "./helpers";

function plan(over: Record<string, unknown> = {}, actor: { uid: string; name: string; role: string } = ACTOR) {
  const v = validateNewAlert(body(over));
  assert.ok(v.ok);
  if (!v.ok) throw new Error("invalid");
  const p = planCreateAlert(v.value, actor, NOW, () => "11111111-2222-3333-4444-555555555555");
  if (!p.ok) throw new Error(p.error);
  return p;
}

const PRIVATE_KEYS = ["createdBy", "createdByName", "createdByUid", "createdByRole", "requestId", "uid", "name"];

test("the public document holds no creator UID or name, and no audit field", () => {
  const p = plan();
  const keys = Object.keys(p.publicDoc);
  for (const k of PRIVATE_KEYS) assert.ok(!keys.includes(k), `public document must not have ${k}`);
  const json = JSON.stringify(p.publicDoc);
  assert.ok(!json.includes(ACTOR.uid), "UID must not appear anywhere in the public document");
  assert.ok(!json.includes(ACTOR.name), "name must not appear anywhere in the public document");
  assert.deepEqual(keys.sort(), [
    "active",
    "alertId",
    "area",
    "coordinates",
    "createdAt",
    "expiresAt",
    "geoCells",
    "issuedBy",
    "message",
    "radiusKm",
    "severity",
    "title",
  ]);
});

test("the private audit document holds the creator, role and request ID", () => {
  const p = plan();
  assert.equal(p.auditDoc.createdByUid, ACTOR.uid);
  assert.equal(p.auditDoc.createdByName, ACTOR.name);
  assert.equal(p.auditDoc.createdByRole, "medical");
  assert.equal(p.auditDoc.requestId, "req-12345678");
  assert.equal(p.auditDoc.alertId, p.alertId);
  assert.equal(p.auditDoc.createdAt.getTime(), NOW);
  assert.equal(plan({ requestId: undefined }).auditDoc.requestId, null);
});

test("active is always true on creation, whatever the caller sends", () => {
  assert.equal(plan({ active: false }).publicDoc.active, true);
  assert.equal(plan().publicDoc.active, true);
});

test("the issuer label comes from the verified role, never from the body", () => {
  assert.equal(plan({ issuedBy: "Administrator" }, { ...ACTOR, role: "rescue" }).publicDoc.issuedBy, "Rescue responder");
  assert.equal(plan({}, { ...ACTOR, role: "medical" }).publicDoc.issuedBy, "Medical responder");
  assert.equal(plan({}, { ...ACTOR, role: "admin" }).publicDoc.issuedBy, "Administrator");
  assert.equal(issuerLabelForRole("victim"), "Responder");
  assert.equal(issuerLabelForRole("__proto__"), "Responder");
  assert.equal(issuerLabelForRole("toString"), "Responder");
});

test("caller-supplied alertId, createdBy and timestamps cannot influence the stored data", () => {
  const p = plan({
    alertId: "attacker-id",
    createdBy: "other-uid",
    createdByName: "Spoofed",
    createdAt: "1999-01-01T00:00:00Z",
    expiresAt: "2999-01-01T00:00:00Z",
    geoCells: ["g0_0"],
  });
  assert.notEqual(p.alertId, "attacker-id");
  assert.equal(p.publicDoc.alertId, p.alertId);
  assert.equal(p.auditDoc.createdByUid, ACTOR.uid);
  assert.equal(p.publicDoc.createdAt.getTime(), NOW);
  assert.equal(p.publicDoc.expiresAt.getTime(), NOW + 6 * HOUR);
  assert.ok(!p.publicDoc.geoCells.includes("g0_0"));
});

test("timestamps and expiry come from the server clock and the validated duration", () => {
  assert.equal(plan({ durationHours: undefined }).publicDoc.expiresAt.getTime(), NOW + 24 * HOUR);
  assert.equal(plan({ durationHours: 168 }).publicDoc.expiresAt.getTime(), NOW + 168 * HOUR);
  assert.equal(plan({ durationHours: 0.25 }).publicDoc.expiresAt.getTime(), NOW + 0.25 * HOUR);
  assert.ok(plan({ durationHours: 168 }).publicDoc.expiresAt.getTime() - NOW <= ALERT_DURATION_MS.max);
});

test("geoCells are computed on the server; region-only alerts are feed-only with no cells", () => {
  const circle = plan();
  assert.ok(circle.publicDoc.geoCells.length > 0);
  assert.ok(circle.publicDoc.geoCells.every((c) => /^g\d+_\d+$/.test(c)));
  const regionOnly = plan({ coordinates: undefined, radiusKm: undefined, area: "Whole district" });
  assert.deepEqual(regionOnly.publicDoc.geoCells, []);
  assert.equal(regionOnly.publicDoc.coordinates, null);
  assert.equal(regionOnly.publicDoc.radiusKm, null);
  assert.equal(regionOnly.publicDoc.area, "Whole district");
});

test("idempotent IDs: the same user and requestId give the same alert; others do not", () => {
  const a = plan();
  const b = plan();
  assert.equal(a.alertId, b.alertId);
  assert.equal(a.idempotent, true);
  assert.notEqual(plan({ requestId: "req-87654321" }).alertId, a.alertId);
  assert.notEqual(plan({}, { ...ACTOR, uid: "uid-someone-else" }).alertId, a.alertId, "another user, same requestId");
  assert.match(a.alertId, /^al_[0-9a-f]{32}$/);
  // without a requestId the ID is random and the plan is not idempotent
  const r = plan({ requestId: undefined });
  assert.equal(r.idempotent, false);
  assert.equal(r.alertId, "al_11111111222233334444555555555555");
  assert.notEqual(alertIdFor("u", null), alertIdFor("u", null));
});

test("a circle the geo module rejects makes the plan fail instead of storing bad cells", () => {
  const p = planCreateAlert(
    { severity: "info", title: "abc", message: "abc", area: "", coordinates: { lat: 90, lng: 0 }, radiusKm: 5, durationHours: 24, requestId: null },
    ACTOR,
    NOW,
  );
  assert.equal(p.ok, false);
});

test("cancellation: an active alert is cancelled, with the actor only in the audit patch", () => {
  const cancelActor = { uid: "uid-canceller", name: "Rescue Lead", role: "rescue" };
  const p = planCancelAlert({ active: true, expiresAtMs: NOW + HOUR }, cancelActor, "Issued in error", NOW);
  assert.equal(p.kind, "cancel");
  if (p.kind === "cancel") {
    assert.deepEqual(p.publicPatch, { active: false });
    assert.ok(!JSON.stringify(p.publicPatch).includes("uid-canceller"));
    assert.ok(!JSON.stringify(p.publicPatch).includes("Rescue Lead"));
    assert.equal(p.auditPatch.cancelledByUid, "uid-canceller");
    assert.equal(p.auditPatch.cancelledByName, "Rescue Lead");
    assert.equal(p.auditPatch.cancelledByRole, "rescue");
    assert.equal(p.auditPatch.cancelReason, "Issued in error");
    assert.equal(p.auditPatch.cancelledAt.getTime(), NOW);
  }
});

test("any responder may cancel an alert somebody else created (D5)", () => {
  for (const role of ["medical", "rescue", "admin"]) {
    const p = planCancelAlert({ active: true, expiresAtMs: NOW + HOUR }, { uid: `u-${role}`, name: "X", role }, null, NOW);
    assert.equal(p.kind, "cancel");
  }
});

test("cancellation is idempotent: a cancelled alert is a success that writes nothing", () => {
  assert.deepEqual(planCancelAlert({ active: false, expiresAtMs: NOW + HOUR }, ACTOR, null, NOW), { kind: "already_cancelled" });
  // also after it expired: a retry still succeeds
  assert.deepEqual(planCancelAlert({ active: false, expiresAtMs: NOW - HOUR }, ACTOR, null, NOW), { kind: "already_cancelled" });
});

test("missing and expired alerts are reported the same way", () => {
  assert.deepEqual(planCancelAlert(null, ACTOR, null, NOW), { kind: "not_found" });
  assert.deepEqual(planCancelAlert({ active: true, expiresAtMs: NOW - 1 }, ACTOR, null, NOW), { kind: "not_found" });
  assert.deepEqual(planCancelAlert({ active: true, expiresAtMs: NOW }, ACTOR, null, NOW), { kind: "not_found" });
  assert.deepEqual(planCancelAlert({ active: true, expiresAtMs: null }, ACTOR, null, NOW), { kind: "not_found" });
});

test("a legacy alert without an active flag can be cancelled", () => {
  assert.equal(planCancelAlert({ active: undefined, expiresAtMs: NOW + HOUR }, ACTOR, null, NOW).kind, "cancel");
});
