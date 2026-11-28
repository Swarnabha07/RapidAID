import test from "node:test";
import assert from "node:assert/strict";
import {
  authorizeReviewActor,
  parseReviewBody,
  planDuplicateReview,
  readReview,
  resolveConfirmPrimaryId,
} from "@/lib/server/duplicate-review";
import { isFieldOp } from "@/lib/server/sweep-store";
import { MIN, NOW, newId, offsetNorth, processed, report } from "./helpers";

const actor = (role = "medical") => ({ uid: "resp1", role, name: "Dr Test" });
const pending = (ids: string[], over: Record<string, unknown> = {}) =>
  report({ createdAt: NOW, duplicateReview: { state: "pending", reason: "ambiguous", candidateIds: ids }, processedAt: 1, ...over });
const primary = (over: Record<string, unknown> = {}) => processed({ createdAt: NOW - 10 * MIN, ...over });

function plan(subject: Record<string, unknown>, body: unknown, prim: Record<string, unknown> | null, role = "medical", pid: string | null = "p1") {
  const parsed = parseReviewBody(body);
  assert.ok(parsed.ok);
  if (!parsed.ok) throw new Error("unreachable");
  return planDuplicateReview({ subjectId: "s1", subject, request: parsed, primaryId: pid, primary: prim, actor: actor(role), now: new Date(NOW), newId });
}

const noPeopleKeys = (p: { subjectPatch: object; primaryPatch: object | null }) => {
  for (const patch of [p.subjectPatch, p.primaryPatch ?? {}]) assert.ok(!("peopleAffected" in patch), "peopleAffected must never be written");
};

test("body parsing: only the three actions; primaryId must look like an id", () => {
  assert.equal(parseReviewBody(null).ok, false);
  assert.equal(parseReviewBody([]).ok, false);
  assert.equal(parseReviewBody({ action: "merge" }).ok, false);
  assert.equal(parseReviewBody({ action: "confirm", primaryId: "../x" }).ok, false);
  assert.equal(parseReviewBody({ action: "confirm", primaryId: 5 }).ok, false);
  assert.deepEqual(parseReviewBody({ action: "dismiss", extra: "ignored" }), { ok: true, action: "dismiss", primaryId: undefined });
});

test("confirm links to a server-suggested primary and increments only the link counter", () => {
  const p = plan(pending(["p1"]), { action: "confirm" }, primary());
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal(p.subjectPatch.isDuplicateOf, "p1");
  assert.equal(p.subjectPatch.duplicateLinkedBy, "human");
  assert.equal((p.subjectPatch.duplicateReview as { state: string }).state, "confirmed");
  assert.equal(p.primaryId, "p1");
  const inc = p.primaryPatch?.linkedReportCount;
  assert.ok(isFieldOp(inc) && inc.__op === "increment" && inc.by === 1);
  noPeopleKeys(p);
});

test("the client cannot choose an arbitrary primary", () => {
  const subject = pending(["p1", "p2"]);
  assert.deepEqual(resolveConfirmPrimaryId(subject, "evil"), { ok: false, status: 400, error: "primaryId is not one of the reports suggested for this review." });
  assert.equal(resolveConfirmPrimaryId(subject, undefined).ok, false, "ambiguous: must choose");
  assert.deepEqual(resolveConfirmPrimaryId(subject, "p2"), { ok: true, primaryId: "p2" });
  assert.deepEqual(resolveConfirmPrimaryId(pending(["only"]), undefined), { ok: true, primaryId: "only" });
  assert.equal(resolveConfirmPrimaryId(pending([]), undefined).ok, false);
  // planner re-checks too (defence in depth)
  const p = plan(pending(["p1"]), { action: "confirm", primaryId: "p1" }, primary(), "medical", "other");
  assert.equal(p.ok, false);
});

test("confirm is refused when the report is not under review", () => {
  assert.equal(resolveConfirmPrimaryId(report(), "p1").ok, false);
  const done = report({ duplicateReview: { state: "dismissed", candidateIds: ["p1"] } });
  const p = plan(done, { action: "confirm" }, primary());
  assert.equal(p.ok, false);
});

test("SOS can never be linked, even by a human", () => {
  const p = plan(pending(["p1"], { isSOS: true }), { action: "confirm" }, primary());
  assert.deepEqual(p.ok === false && [p.status, p.error], [409, "SOS reports are never linked as duplicates."]);
  // nor can an SOS be the primary
  const q = plan(pending(["p1"]), { action: "confirm" }, primary({ isSOS: true }));
  assert.equal(q.ok, false);
});

test("never links to a resolved, duplicate, or under-review primary, nor creates chains", () => {
  for (const over of [{ status: "resolved" }, { isDuplicateOf: "x" }, { duplicateReview: { state: "pending" } }, { category: "water" }, { processedAt: null }]) {
    assert.equal(plan(pending(["p1"]), { action: "confirm" }, primary(over)).ok, false, JSON.stringify(over));
  }
  assert.equal(plan(pending(["p1"], { linkedReportCount: 2 }), { action: "confirm" }, primary()).ok, false, "a primary of others cannot become a duplicate");
  assert.equal(plan(pending(["p1"], { isDuplicateOf: "z" }), { action: "confirm" }, primary()).ok, false);
  assert.equal(plan(pending(["p1"], { status: "resolved" }), { action: "confirm" }, primary()).ok, false);
});

test("the geometry and time criteria are re-checked on confirm", () => {
  assert.equal(plan(pending(["p1"]), { action: "confirm" }, primary({ location: { lat: 10, lng: 10 } })).ok, false);
  assert.equal(plan(pending(["p1"]), { action: "confirm" }, primary({ createdAt: NOW - 45 * MIN })).ok, false);
  assert.equal(plan(pending(["p1"]), { action: "confirm" }, primary({ location: offsetNorth(100) })).ok, true);
  assert.equal(plan(pending(["p1"]), { action: "confirm" }, null).ok, false);
});

test("dismiss keeps the report separate and writes no link", () => {
  const p = plan(pending(["p1"]), { action: "dismiss" }, null, "medical", null);
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal((p.subjectPatch.duplicateReview as { state: string }).state, "dismissed");
  assert.ok(!("isDuplicateOf" in p.subjectPatch));
  assert.equal(p.primaryPatch, null);
  assert.equal(plan(report(), { action: "dismiss" }, null, "medical", null).ok, false);
});

test("unlink clears the link, decrements the counter, and never touches peopleAffected", () => {
  const linked = report({ isDuplicateOf: "p1", duplicateLinkedBy: "auto", peopleAffected: 7 });
  const p = plan(linked, { action: "unlink" }, primary({ linkedReportCount: 1 }));
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal(p.subjectPatch.isDuplicateOf, null);
  assert.equal(p.subjectPatch.duplicateLinkedBy, null);
  assert.equal((p.subjectPatch.duplicateReview as { state: string }).state, "unlinked");
  const dec = p.primaryPatch?.linkedReportCount;
  assert.ok(isFieldOp(dec) && dec.__op === "increment" && dec.by === -1);
  noPeopleKeys(p);
});

test("unlink never drives the counter below zero and works when the primary is gone", () => {
  const linked = report({ isDuplicateOf: "p1" });
  const zero = plan(linked, { action: "unlink" }, primary({ linkedReportCount: 0 }));
  assert.ok(zero.ok);
  if (zero.ok) assert.ok(!("linkedReportCount" in (zero.primaryPatch ?? {})));
  const gone = plan(linked, { action: "unlink" }, null);
  assert.ok(gone.ok && gone.primaryPatch === null && gone.primaryId === null);
  assert.equal(plan(report(), { action: "unlink" }, null, "medical", null).ok, false);
});

test("authorization: responders only; medical/rescue only on their own dashboard; admin on both", () => {
  const s = pending(["p1"]);
  assert.equal(authorizeReviewActor(actor("victim"), s)?.status, 403);
  assert.equal(authorizeReviewActor(actor("rescue"), s)?.status, 403);
  assert.equal(authorizeReviewActor(actor("medical"), s), null);
  assert.equal(authorizeReviewActor(actor("admin"), s), null);
  assert.equal(plan(s, { action: "dismiss" }, null, "victim", null).ok, false);
  assert.equal(plan(s, { action: "dismiss" }, null, "rescue", null).ok, false);
});

test("audit trail entries record the verified actor and a timestamp; all plans stay arrayUnion/increment only", () => {
  const p = plan(pending(["p1"]), { action: "confirm" }, primary());
  assert.ok(p.ok);
  if (!p.ok) return;
  const op = p.subjectPatch.activityTrail;
  assert.ok(isFieldOp(op) && op.__op === "arrayUnion");
  const entry = (op as { values: Array<Record<string, unknown>> }).values[0];
  assert.equal(entry.actorUid, "resp1");
  assert.equal(entry.actorName, "Dr Test");
  assert.equal(entry.timestamp, new Date(NOW).toISOString());
  assert.deepEqual(readReview(report()), { state: null, reason: null, candidateIds: [] });
});
