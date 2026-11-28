import test from "node:test";
import assert from "node:assert/strict";
import { DEDUPE_POLICY } from "@/lib/constants/report";
import { evaluateCandidate, isProcessed, planDedupe } from "@/lib/server/dedupe";
import { haversineKm, isValidCoordinate, toMillis } from "@/lib/server/geo-time";
import { MIN, NOW, offsetNorth, processed, report } from "./helpers";

const subject = (over: Record<string, unknown> = {}) => report({ createdAt: NOW, ...over });
const cand = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  data: processed({ createdAt: NOW - 10 * MIN, urgency: "high", ...over }),
});

test("haversine: known distances and symmetry", () => {
  const a = { lat: 22.5726, lng: 88.3639 };
  assert.equal(haversineKm(a, a), 0);
  const b = offsetNorth(500);
  assert.ok(Math.abs(haversineKm(a, b) - 0.5) < 0.005);
  assert.equal(haversineKm(a, b), haversineKm(b, a));
  // Kolkata -> Delhi is roughly 1,300 km
  const d = haversineKm(a, { lat: 28.6139, lng: 77.209 });
  assert.ok(d > 1250 && d < 1350);
});

test("toMillis handles Timestamp-likes, Dates, numbers, ISO strings and garbage", () => {
  assert.equal(toMillis({ toMillis: () => 5 }), 5);
  assert.equal(toMillis({ toDate: () => new Date(7) }), 7);
  assert.equal(toMillis({ seconds: 2, nanoseconds: 5_000_000 }), 2005);
  assert.equal(toMillis({ _seconds: 3, _nanoseconds: 0 }), 3000);
  assert.equal(toMillis(new Date(9)), 9);
  assert.equal(toMillis("1970-01-01T00:00:01.000Z"), 1000);
  for (const bad of [null, undefined, "nope", NaN, new Date("x"), {}, [], true]) assert.equal(toMillis(bad), null);
});

test("coordinate validation rejects invalid and legacy locations", () => {
  assert.ok(isValidCoordinate(0, 0));
  for (const [lat, lng] of [[NaN, 1], [91, 0], [0, 181], ["1", 2], [null, null], [undefined, 1]]) {
    assert.equal(isValidCoordinate(lat, lng), false);
  }
});

test("a single nearby, same-category, older report is linked", () => {
  const d = planDedupe("new", subject(), [cand("old")], false);
  assert.equal(d.kind, "link");
  assert.equal(d.kind === "link" && d.primaryId, "old");
});

test("boundary: exactly 30 minutes matches, 30 minutes + 1 ms does not", () => {
  const edge = { id: "e", data: processed({ createdAt: NOW - DEDUPE_POLICY.windowMinutes * MIN }) };
  assert.equal(planDedupe("new", subject(), [edge], false).kind, "link");
  const over = { id: "o", data: processed({ createdAt: NOW - DEDUPE_POLICY.windowMinutes * MIN - 1 }) };
  const d = planDedupe("new", subject(), [over], false);
  assert.deepEqual(d, { kind: "mark", outcome: "no_match" });
});

test("boundary: just inside 0.5 km matches, just outside does not", () => {
  assert.equal(planDedupe("new", subject(), [cand("in", { location: offsetNorth(495) })], false).kind, "link");
  assert.deepEqual(planDedupe("new", subject(), [cand("out", { location: offsetNorth(510) })], false), {
    kind: "mark",
    outcome: "no_match",
  });
});

test("different category never matches", () => {
  const d = planDedupe("new", subject(), [cand("w", { category: "water" })], false);
  assert.deepEqual(d, { kind: "mark", outcome: "no_match" });
});

test("SOS: never linked as the new report, never used as the primary", () => {
  assert.deepEqual(planDedupe("sos", subject({ isSOS: true }), [cand("old")], false), {
    kind: "mark",
    outcome: "sos_excluded",
  });
  assert.deepEqual(planDedupe("new", subject(), [cand("s", { isSOS: true })], false), {
    kind: "mark",
    outcome: "no_match",
  });
  // SOS exclusion also wins over every other condition (truncation, ambiguity, urgency)
  assert.equal(planDedupe("sos", subject({ isSOS: true, urgency: "critical" }), [cand("a"), cand("b")], true).kind, "mark");
});

test("never links to resolved reports, duplicates (no chains), pending review or unprocessed ones", () => {
  const cases: Array<Record<string, unknown>> = [
    { status: "resolved" },
    { isDuplicateOf: "someone" },
    { duplicateReview: { state: "pending" } },
    { processedAt: null },
    { status: "weird" },
  ];
  for (const over of cases) {
    assert.deepEqual(planDedupe("new", subject(), [cand("c", over)], false), { kind: "mark", outcome: "no_match" }, JSON.stringify(over));
  }
  // an acknowledged or assigned primary is fine
  assert.equal(planDedupe("new", subject(), [cand("p", { status: "in_progress" })], false).kind, "link");
  assert.equal(planDedupe("new", subject(), [cand("p", { status: "dispatched" })], false).kind, "link");
  // dismissed / unlinked review history does not block a primary
  assert.equal(planDedupe("new", subject(), [cand("p", { duplicateReview: { state: "dismissed" } })], false).kind, "link");
});

test("candidates must be older; equal time is broken by id so only one is the primary", () => {
  assert.deepEqual(planDedupe("a", subject(), [{ id: "b", data: processed({ createdAt: NOW }) }], false), {
    kind: "mark",
    outcome: "no_match",
  });
  assert.equal(planDedupe("b", subject(), [{ id: "a", data: processed({ createdAt: NOW }) }], false).kind, "link");
  assert.deepEqual(planDedupe("new", subject(), [cand("future", { createdAt: NOW + MIN })], false), {
    kind: "mark",
    outcome: "no_match",
  });
  assert.equal(evaluateCandidate("x", subject(), "x", subject()).ok, false);
});

test("invalid and legacy documents are handled safely (never throw, never link)", () => {
  for (const loc of [undefined, null, {}, { lat: "1", lng: "2" }, { lat: NaN, lng: 1 }, { lat: 200, lng: 0 }, "text"]) {
    assert.deepEqual(planDedupe("n", subject({ location: loc }), [cand("o")], false), { kind: "mark", outcome: "invalid_location" });
  }
  assert.deepEqual(planDedupe("n", subject({ createdAt: undefined }), [cand("o")], false), { kind: "mark", outcome: "invalid_report" });
  assert.deepEqual(planDedupe("n", subject({ category: "alien" }), [cand("o")], false), { kind: "mark", outcome: "invalid_report" });
  // bad candidates are ignored
  const bad = [
    { id: "1", data: processed({ location: null }) },
    { id: "2", data: processed({ createdAt: "garbage" }) },
    { id: "3", data: {} },
  ];
  assert.deepEqual(planDedupe("n", subject(), bad, false), { kind: "mark", outcome: "no_match" });
});

test("two or more eligible primaries: human review, never an automatic link", () => {
  const d = planDedupe("n", subject(), [cand("a", { location: offsetNorth(300) }), cand("b", { location: offsetNorth(100) })], false);
  assert.equal(d.kind, "review");
  assert.equal(d.kind === "review" && d.reason, "ambiguous");
  assert.deepEqual(d.kind === "review" && d.candidateIds, ["b", "a"], "nearest first");
});

test("new report more urgent than the primary goes to review; equal or lower links", () => {
  const higher = planDedupe("n", subject({ urgency: "critical", urgencyWeight: 3 }), [cand("p", { urgency: "high" })], false);
  assert.equal(higher.kind === "review" && higher.reason, "higher_urgency");
  assert.equal(planDedupe("n", subject({ urgency: "high" }), [cand("p", { urgency: "high" })], false).kind, "link");
  assert.equal(planDedupe("n", subject({ urgency: "normal" }), [cand("p", { urgency: "critical" })], false).kind, "link");
});

test("a truncated scan never links automatically", () => {
  const d = planDedupe("n", subject(), [cand("p")], true);
  assert.equal(d.kind === "review" && d.reason, "truncated_scan");
  assert.deepEqual(planDedupe("n", subject(), [], true), { kind: "mark", outcome: "scan_truncated" });
});

test("a report a responder already acted on or escalated is never hidden automatically", () => {
  for (const over of [{ status: "in_progress" }, { status: "dispatched" }, { escalated: true }]) {
    const d = planDedupe("n", subject(over), [cand("p")], false);
    assert.equal(d.kind === "review" && d.reason, "subject_already_actioned", JSON.stringify(over));
  }
});

test("review candidates are capped", () => {
  const many = Array.from({ length: 9 }, (_, i) => cand(`c${i}`, { location: offsetNorth(10 + i) }));
  const d = planDedupe("n", subject(), many, false);
  assert.equal(d.kind === "review" && d.candidateIds.length, DEDUPE_POLICY.maxReviewCandidates);
});

test("isProcessed", () => {
  assert.equal(isProcessed({}), false);
  assert.equal(isProcessed({ processedAt: null }), false);
  assert.equal(isProcessed({ processedAt: 1 }), true);
});
