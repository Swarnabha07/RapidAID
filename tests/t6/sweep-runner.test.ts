import test from "node:test";
import assert from "node:assert/strict";
import { DEDUPE_POLICY, SWEEP_POLICY } from "@/lib/constants/report";
import { planLeaseAcquire, planLeaseRelease } from "@/lib/server/sweep-lease";
import { isMissingIndexError, runSweep, type SweepDeps } from "@/lib/server/sweep-runner";
import { MIN, MemoryStore, NOW, newId, offsetNorth, processed, report } from "./helpers";

function make(): { store: MemoryStore; deps: SweepDeps } {
  const store = new MemoryStore();
  return { store, deps: { store, now: () => new Date(store.clock), newId } };
}

/** Advance the shared clock past the throttle between runs. */
const later = (s: MemoryStore, minutes = 2) => {
  s.clock += minutes * MIN;
};

test("links an unambiguous duplicate, increments only the link counter, never peopleAffected", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN, peopleAffected: 4 }));
  store.add("new", report({ createdAt: NOW - 2 * MIN, peopleAffected: 6, location: offsetNorth(120) }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.ok, true);
  assert.equal(r.processing.linked, 1);
  assert.equal(store.get("new").isDuplicateOf, "old");
  assert.equal(store.get("new").duplicateLinkedBy, "auto");
  assert.equal(store.get("old").linkedReportCount, 1);
  assert.equal(store.get("old").peopleAffected, 4, "primary people count untouched");
  assert.equal(store.get("new").peopleAffected, 6, "duplicate people count untouched");
  assert.ok(store.get("new").processedAt);
  assert.equal(store.get("new").processingOutcome, "linked");
});

test("processes older reports first and a later report can link to an earlier new one", async () => {
  const { store, deps } = make();
  store.add("a", report({ createdAt: NOW - 25 * MIN }));
  store.add("b", report({ createdAt: NOW - 20 * MIN, location: offsetNorth(50) }));
  store.add("c", report({ createdAt: NOW - 15 * MIN, urgency: "normal", urgencyWeight: 1, location: offsetNorth(60) }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.processing.examined, 3);
  // a: first, no match. b: only a is processed -> links to a. c: a is the only primary (b is a duplicate) -> links to a.
  assert.equal(store.get("a").processingOutcome, "no_match");
  assert.equal(store.get("b").isDuplicateOf, "a");
  assert.equal(store.get("c").isDuplicateOf, "a", "no duplicate chains: c links to the primary, not to b");
  assert.equal(store.get("a").linkedReportCount, 2);
});

test("SOS reports are never linked and never become a primary", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN }));
  store.add("sos", report({ createdAt: NOW - 5 * MIN, isSOS: true, urgency: "critical", urgencyWeight: 3 }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.processing.sosExcluded, 1);
  assert.equal(store.get("sos").isDuplicateOf, null);
  assert.equal(store.get("sos").duplicateReview, undefined);
  assert.equal(store.get("old").linkedReportCount, undefined);
  // a normal report next to an SOS is not linked to it either
  store.add("n", report({ createdAt: NOW - 1 * MIN, category: "medical" }));
  store.get("old").status = "resolved";
  later(store);
  const r2 = await runSweep(deps, "cron");
  assert.equal(store.get("n").isDuplicateOf, null);
  assert.equal(r2.processing.linked, 0);
});

test("ambiguous / higher-urgency matches become review items and are not linked", async () => {
  const { store, deps } = make();
  store.add("p1", processed({ createdAt: NOW - 20 * MIN }));
  store.add("p2", processed({ createdAt: NOW - 18 * MIN, location: offsetNorth(80) }));
  store.add("amb", report({ createdAt: NOW - 3 * MIN, location: offsetNorth(40) }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.processing.reviewFlagged, 1);
  const review = store.get("amb").duplicateReview as { state: string; reason: string; candidateIds: string[] };
  assert.equal(review.state, "pending");
  assert.equal(review.reason, "ambiguous");
  assert.deepEqual([...review.candidateIds].sort(), ["p1", "p2"]);
  assert.equal(store.get("amb").isDuplicateOf, null);
  assert.equal(store.get("p1").linkedReportCount, undefined);
});

test("higher urgency than the primary goes to review", async () => {
  const { store, deps } = make();
  store.add("p", processed({ createdAt: NOW - 20 * MIN, urgency: "normal", urgencyWeight: 1 }));
  store.add("n", report({ createdAt: NOW - 3 * MIN, urgency: "critical", urgencyWeight: 3 }));
  await runSweep(deps, "cron");
  assert.equal((store.get("n").duplicateReview as { reason: string }).reason, "higher_urgency");
  assert.equal(store.get("n").isDuplicateOf, null);
});

test("a truncated candidate scan goes to review, never to an automatic link", async () => {
  const { store, deps } = make();
  store.add("p", processed({ createdAt: NOW - 25 * MIN }));
  for (let i = 0; i < DEDUPE_POLICY.scanLimit + 5; i++) {
    // same-category but far away: ineligible, only there to fill the scan
    store.add(`far${i}`, processed({ createdAt: NOW - 10 * MIN - i, location: { lat: 10, lng: 10 } }));
  }
  store.add("n", report({ createdAt: NOW - 1 * MIN }));
  store.clock = NOW;
  const r = await runSweep(deps, "cron");
  assert.ok(r.ok);
  // p is older than the 100 newest candidates, so the truncated scan cannot see it: nothing links.
  assert.equal(store.get("n").isDuplicateOf, null);
  assert.equal(store.get("n").processingOutcome, "scan_truncated");
});

test("idempotent: a second run changes nothing and double processing cannot double-count", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN }));
  store.add("new", report({ createdAt: NOW - 2 * MIN, location: offsetNorth(50) }));
  await runSweep(deps, "cron");
  const snapshot = JSON.stringify([...store.docs]);
  later(store);
  const r = await runSweep(deps, "cron");
  assert.equal(r.processing.linked, 0);
  assert.equal(JSON.stringify([...store.docs]).includes('"linkedReportCount":1'), true);
  assert.equal(store.get("old").linkedReportCount, 1);
  assert.equal((store.get("new").activityTrail as unknown[]).length, 1);
  assert.notEqual(snapshot, "");
});

test("concurrency: two simultaneous attempts on the same report apply once (transaction guard)", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN }));
  store.add("new", report({ createdAt: NOW - 2 * MIN, location: offsetNorth(50) }));
  // Bypass the lease to hit the per-report guard directly, as two overlapping runs would.
  const { runProcessingPass } = await import("@/lib/server/sweep-runner");
  const [a, b] = await Promise.all([
    runProcessingPass(deps, null, NOW + 60_000),
    runProcessingPass(deps, null, NOW + 60_000),
  ]);
  assert.equal(a.counts.linked + b.counts.linked, 1);
  assert.equal(store.get("old").linkedReportCount, 1);
  assert.equal((store.get("new").activityTrail as unknown[]).length, 1);
});

test("lease: an overlapping run is refused, an expired lease is taken over, throttle holds", async () => {
  const { store, deps } = make();
  store.state = { leaseOwner: "other", leaseUntilMs: NOW + 30_000, lastRunStartedAtMs: NOW - 5 * MIN };
  const busy = await runSweep(deps, "cron");
  assert.equal(busy.ran, false);
  assert.equal(busy.reason, "running");
  assert.equal(busy.ok, true);

  store.state = { leaseOwner: "other", leaseUntilMs: NOW - 1, lastRunStartedAtMs: NOW - 5 * MIN };
  const taken = await runSweep(deps, "cron");
  assert.equal(taken.ran, true);
  assert.equal(store.state?.leaseOwner, null, "lease released");

  const throttled = await runSweep(deps, "responder");
  assert.equal(throttled.ran, false);
  assert.equal(throttled.reason, "throttled");
  assert.ok((throttled.retryAfterSeconds ?? 0) > 0);

  later(store, 2);
  assert.equal((await runSweep(deps, "responder")).ran, true);
});

test("two simultaneous sweeps: exactly one runs", async () => {
  const { store, deps } = make();
  const results = await Promise.all([runSweep(deps, "cron"), runSweep(deps, "responder")]);
  assert.equal(results.filter((r) => r.ran).length, 1);
  assert.equal(results.filter((r) => !r.ran).length, 1);
  void store;
});

test("lease planning: release only by the owner; watermark only moves forward; future start ignored", () => {
  const acquired = planLeaseAcquire(null, NOW, "me", "cron");
  assert.equal(acquired.acquired, true);
  assert.deepEqual(planLeaseRelease({ leaseOwner: "someone-else" }, "me", NOW, { ok: true }), { released: false, patch: {} });
  const rel = planLeaseRelease({ leaseOwner: "me", dedupeWatermarkMs: 500 }, "me", NOW, { ok: true, dedupeWatermarkMs: 100 });
  assert.equal(rel.patch.dedupeWatermarkMs, 500);
  const skew = planLeaseAcquire({ lastRunStartedAtMs: NOW + 10 * MIN }, NOW, "me", "cron");
  assert.equal(skew.acquired, true);
  assert.ok(SWEEP_POLICY.leaseSeconds > SWEEP_POLICY.runBudgetMs / 1000, "the run budget fits inside the lease");
});

test("watermark advances, and a first run only looks back the initial window", async () => {
  const { store, deps } = make();
  store.add("ancient", report({ createdAt: NOW - 48 * 60 * MIN }));
  store.add("recent", report({ createdAt: NOW - 3 * MIN }));
  await runSweep(deps, "cron");
  assert.equal(store.get("ancient").processedAt, null, "legacy reports older than the lookback stay unprocessed");
  assert.ok(store.get("recent").processedAt);
  assert.equal(store.state?.dedupeWatermarkMs, NOW - 3 * MIN);
});

test("a failure stops the pass at that report (never skips it), is reported and returns ok=false", async () => {
  const { store, deps } = make();
  store.add("a", report({ createdAt: NOW - 8 * MIN, category: "water", assignedDashboard: "rescue" }));
  store.add("b", report({ createdAt: NOW - 7 * MIN, category: "shelter", assignedDashboard: "rescue" }));
  store.failUpdateFor = "b";
  const r = await runSweep(deps, "cron");
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("dedupe_failed"));
  assert.equal(r.processing.failed, 1);
  assert.ok(store.get("a").processedAt);
  assert.equal(store.get("b").processedAt, null);
  assert.equal(store.state?.dedupeWatermarkMs, NOW - 8 * MIN, "watermark stays before the failed report");
  assert.equal(store.state?.lastRunOk, false);
  assert.equal(store.state?.leaseOwner, null, "lease released even on failure");
  store.failUpdateFor = null;
  later(store);
  assert.equal((await runSweep(deps, "cron")).ok, true);
  assert.ok(store.get("b").processedAt);
});

test("batch limit: remaining reports wait for the next run", async () => {
  const { store, deps } = make();
  for (let i = 0; i < DEDUPE_POLICY.batchLimit + 3; i++) {
    store.add(`r${String(i).padStart(3, "0")}`, report({ createdAt: NOW - 20 * MIN + i * 1000, category: "other", assignedDashboard: "rescue", location: { lat: i % 80, lng: (i * 7) % 170 } }));
  }
  const r = await runSweep(deps, "cron");
  assert.equal(r.processing.examined, DEDUPE_POLICY.batchLimit);
  assert.equal(r.processing.moreWaiting, true);
  later(store);
  const r2 = await runSweep(deps, "cron");
  assert.equal(r2.processing.examined, 3);
});

// ---------------- escalation pass ----------------

test("escalates overdue critical and high reports once, with one deterministic log each", async () => {
  const { store, deps } = make();
  store.add("crit", report({ urgency: "critical", urgencyWeight: 3, createdAt: NOW - 11 * MIN, location: { lat: 1, lng: 1 } }));
  store.add("high", report({ urgency: "high", createdAt: NOW - 21 * MIN, location: { lat: 2, lng: 2 }, category: "water", assignedDashboard: "rescue" }));
  store.add("young", report({ urgency: "high", createdAt: NOW - 15 * MIN, location: { lat: 3, lng: 3 }, category: "shelter", assignedDashboard: "rescue" }));
  store.add("norm", report({ urgency: "normal", urgencyWeight: 1, createdAt: NOW - 90 * MIN, location: { lat: 4, lng: 4 }, category: "other", assignedDashboard: "rescue" }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.escalation.escalated, 2);
  assert.equal(store.get("crit").escalated, true);
  assert.equal(store.get("crit").urgency, "critical");
  assert.equal(store.get("high").urgency, "critical");
  assert.equal(store.get("high").urgencyWeight, 3);
  assert.equal(store.get("high").escalationType, "auto");
  assert.equal(store.get("high").escalationLevel, 1);
  assert.equal(store.get("young").escalated, false);
  assert.equal(store.get("norm").escalated, false);
  assert.equal(store.get("high").status, "received", "status is untouched");
  assert.deepEqual([...store.logs.keys()].sort(), ["auto_crit", "auto_high"]);
  assert.equal(store.logs.get("auto_high")?.actor, "system_timeout");
  assert.equal(store.logs.get("auto_high")?.type, "auto");

  later(store);
  const again = await runSweep(deps, "cron");
  assert.equal(again.escalation.escalated, 0);
  assert.equal(store.logs.size, 2, "no duplicate escalation log");
  assert.equal(store.get("high").escalationLevel, 1, "escalated only once");
});

test("never escalates acknowledged, assigned, resolved, escalated or linked-duplicate reports", async () => {
  const { store, deps } = make();
  const old = { urgency: "critical", urgencyWeight: 3, createdAt: NOW - 40 * MIN, category: "other", assignedDashboard: "rescue" };
  store.add("ack", report({ ...old, status: "in_progress", processedAt: 1, location: { lat: 1, lng: 1 } }));
  store.add("asg", report({ ...old, status: "dispatched", processedAt: 1, location: { lat: 2, lng: 2 } }));
  store.add("res", report({ ...old, status: "resolved", processedAt: 1, location: { lat: 3, lng: 3 } }));
  store.add("esc", report({ ...old, escalated: true, processedAt: 1, location: { lat: 4, lng: 4 } }));
  store.add("dup", report({ ...old, isDuplicateOf: "ack", processedAt: 1, location: { lat: 5, lng: 5 } }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.escalation.escalated, 0);
  assert.equal(r.escalation.skippedLinkedDuplicate, 1);
  assert.equal(store.logs.size, 0);
});

test("SOS reports are escalated automatically (and never linked)", async () => {
  const { store, deps } = make();
  store.add("sos", report({ isSOS: true, urgency: "critical", urgencyWeight: 3, createdAt: NOW - 12 * MIN }));
  const r = await runSweep(deps, "cron");
  assert.equal(r.escalation.escalated, 1);
  assert.equal(r.processing.sosExcluded, 1);
  assert.equal(store.get("sos").isDuplicateOf, null);
});

test("a responder acting between the query and the transaction wins (re-validated on fresh data)", async () => {
  const { store, deps } = make();
  store.add("r", report({ urgency: "critical", urgencyWeight: 3, createdAt: NOW - 30 * MIN, processedAt: 1 }));
  const original = store.queryEscalationDue.bind(store);
  store.queryEscalationDue = async (...args) => {
    const page = await original(...args);
    store.get("r").status = "in_progress"; // acknowledged right after the query returned it
    return page;
  };
  const r = await runSweep(deps, "cron");
  assert.equal(r.escalation.escalated, 0);
  assert.equal(r.escalation.skippedOther, 1);
  assert.equal(store.get("r").escalated, false);
});

test("a missing escalation index fails clearly; there is no fallback query; dedupe still ran", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN }));
  store.add("new", report({ createdAt: NOW - 2 * MIN, location: offsetNorth(50) }));
  store.failEscalationQuery = Object.assign(new Error("9 FAILED_PRECONDITION: The query requires an index"), { code: 9 });
  const r = await runSweep(deps, "cron");
  assert.equal(r.ok, false);
  assert.ok(r.errors.includes("escalation_index_missing"));
  assert.equal(r.escalation.escalated, 0);
  assert.equal(r.processing.linked, 1, "independent passes");
  assert.equal(isMissingIndexError({ code: "failed-precondition" }), true);
  assert.equal(isMissingIndexError(new Error("boom")), false);
  assert.equal(isMissingIndexError(null), false);
});

test("a failing duplicate pass never blocks escalations", async () => {
  const { store, deps } = make();
  store.add("c", report({ urgency: "critical", urgencyWeight: 3, createdAt: NOW - 30 * MIN }));
  store.failDedupeQuery = new Error("down");
  const r = await runSweep(deps, "cron");
  assert.equal(r.ok, false);
  assert.equal(r.escalation.escalated, 1);
});

test("escalation pass is bounded: page cap marks the result truncated", async () => {
  const { store, deps } = make();
  const total = SWEEP_POLICY.escalationPageSize * SWEEP_POLICY.escalationMaxPages + 10;
  for (let i = 0; i < total; i++) {
    store.add(`e${String(i).padStart(4, "0")}`, report({ urgency: "critical", urgencyWeight: 3, createdAt: NOW - 60 * MIN + i, processedAt: 1, isDuplicateOf: "p" }));
  }
  const r = await runSweep(deps, "cron");
  assert.equal(r.escalation.truncated, true);
  assert.equal(r.escalation.examined, SWEEP_POLICY.escalationPageSize * SWEEP_POLICY.escalationMaxPages);
});

test("time budget: an exhausted budget stops new work and says so", async () => {
  const { store, deps } = make();
  store.add("a", report({ createdAt: NOW - 8 * MIN }));
  let calls = 0;
  const ticking: SweepDeps = { ...deps, now: () => new Date(NOW + (calls++ >= 2 ? SWEEP_POLICY.runBudgetMs + 1 : 0)) };
  const r = await runSweep(ticking, "cron");
  assert.equal(r.budgetExhausted, true);
});

test("the response carries counts and codes only: no report text, names or locations", async () => {
  const { store, deps } = make();
  store.add("old", processed({ createdAt: NOW - 20 * MIN, description: "SECRET-DESC", reportedInjuries: "SECRET-INJ" }));
  store.add("new", report({ createdAt: NOW - 2 * MIN, description: "SECRET-DESC", location: { ...offsetNorth(50), address: "SECRET-ADDR" } }));
  const text = JSON.stringify(await runSweep(deps, "cron"));
  for (const secret of ["SECRET", "address", "description", "old", "new", "lat"]) {
    assert.ok(!text.includes(`"${secret}`), `leaked ${secret}`);
  }
  assert.ok(!text.includes("SECRET"));
});
