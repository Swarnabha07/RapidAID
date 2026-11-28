import test from "node:test";
import assert from "node:assert/strict";
import { ESCALATION_POLICY, SWEEP_POLICY } from "@/lib/constants/report";
import {
  mapReportLinkFields,
  mapReportToMedicalIncident,
  mapReportToRescueIncident,
  type Report,
} from "@/lib/types/report";
import { buildRows, canCollapseUnder, groupQueue, linkedLabel, type GroupableItem } from "@/lib/utils/duplicate-groups";
import { describeWatch, evaluateWatch, summarizeWatch, type WatchItem } from "@/lib/utils/escalation-watch";
import { confirmDuplicatePayload, performDuplicateReview } from "@/lib/utils/duplicate-review-client";
import { describeBackup, jitteredInterval, shouldRunBackup, triggerSweep } from "@/lib/utils/sweep-client";
import { parseReviewBody } from "@/lib/server/duplicate-review";

const MIN = 60_000;
const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);

const item = (id: string, over: Partial<GroupableItem> = {}): GroupableItem => ({
  id, isSOS: false, isDuplicateOf: null, awaitingAcknowledgement: true, status: "Open", linkedCount: 0, ...over,
});
const ids = (rows: { item: { id: string } }[]) => rows.map((r) => r.item.id);

// ---------------- grouping ----------------

test("a linked duplicate collapses under its loaded, open primary", () => {
  const g = groupQueue([item("p"), item("d", { isDuplicateOf: "p" }), item("x")]);
  assert.deepEqual(ids(g), ["p", "x"]);
  assert.deepEqual(g[0].linked.map((l) => l.id), ["d"]);
});

test("never hidden: primary not loaded / resolved / itself a duplicate / SOS on either side / already actioned", () => {
  const cases: Array<[string, GroupableItem[]]> = [
    ["primary not loaded", [item("d", { isDuplicateOf: "gone" })]],
    ["primary resolved", [item("p", { status: "Resolved" }), item("d", { isDuplicateOf: "p" })]],
    ["primary is a duplicate (chain)", [item("p", { isDuplicateOf: "z" }), item("z"), item("d", { isDuplicateOf: "p" })]],
    ["duplicate is SOS", [item("p"), item("d", { isDuplicateOf: "p", isSOS: true })]],
    ["primary is SOS", [item("p", { isSOS: true }), item("d", { isDuplicateOf: "p" })]],
    ["duplicate acknowledged", [item("p"), item("d", { isDuplicateOf: "p", awaitingAcknowledgement: false, status: "In progress" })]],
    ["duplicate resolved", [item("p"), item("d", { isDuplicateOf: "p", status: "Resolved", awaitingAcknowledgement: false })]],
    ["self link", [item("d", { isDuplicateOf: "d" })]],
  ];
  for (const [name, list] of cases) {
    // The duplicate under test ("d", or "d" itself in the self-link case) must stay a visible row.
    assert.ok(ids(groupQueue(list)).includes("d"), `${name}: the duplicate must stay visible`);
  }
  // Chain: p is a duplicate of z (collapsed under z), but d, linked to p, is not hidden under p.
  assert.deepEqual(ids(groupQueue([item("p", { isDuplicateOf: "z" }), item("z"), item("d", { isDuplicateOf: "p" })])), ["z", "d"]);
});

test("cycles cannot hide reports", () => {
  const g = groupQueue([item("a", { isDuplicateOf: "b" }), item("b", { isDuplicateOf: "a" })]);
  assert.equal(g.length, 2);
});

test("SOS reports are always top-level rows, even when flagged as linked", () => {
  const list = [item("p"), item("s", { isSOS: true, isDuplicateOf: "p" })];
  assert.equal(canCollapseUnder(list[1], list[0]), false);
  assert.deepEqual(ids(buildRows(list, { showAll: false, expandedIds: new Set(), selectedId: null }).rows), ["p", "s"]);
});

test("Show all lists every loaded report; expansion and selection reveal children", () => {
  const list = [item("p"), item("d1", { isDuplicateOf: "p" }), item("d2", { isDuplicateOf: "p" })];
  const base = { showAll: false, expandedIds: new Set<string>(), selectedId: null };
  const collapsed = buildRows(list, base);
  assert.deepEqual(ids(collapsed.rows), ["p"]);
  assert.equal(collapsed.collapsedTotal, 2);
  assert.equal(collapsed.rows[0].linkedLoaded, 2);
  assert.deepEqual(ids(buildRows(list, { ...base, expandedIds: new Set(["p"]) }).rows), ["p", "d1", "d2"]);
  assert.deepEqual(ids(buildRows(list, { ...base, selectedId: "d2" }).rows), ["p", "d1", "d2"], "a selected duplicate is never hidden");
  const all = buildRows(list, { ...base, showAll: true });
  assert.deepEqual(ids(all.rows), ["p", "d1", "d2"]);
  assert.equal(all.collapsedTotal, 0);
  assert.ok(buildRows(list, { ...base, expandedIds: new Set(["p"]) }).rows[1].child);
});

test("needs-review reports are ordinary visible rows (they are not linked)", () => {
  assert.equal(groupQueue([item("p"), item("r")]).length, 2);
});

test("link labels never add people counts and disclose reports that are not loaded", () => {
  assert.equal(linkedLabel(1, 1), "1 linked report");
  assert.equal(linkedLabel(2, 2), "2 linked reports");
  assert.equal(linkedLabel(2, 5), "2 linked reports (5 in total, 3 not loaded)");
});

// ---------------- watch status ----------------

const w = (over: Partial<WatchItem> = {}): WatchItem => ({
  urgency: "Critical", status: "Open", awaitingAcknowledgement: true, isDuplicateOf: null,
  escalated: false, escalationKind: null, createdAtMs: NOW, ...over,
});
const at = (over: Partial<WatchItem>, ageMin: number) => evaluateWatch(w({ createdAtMs: NOW - ageMin * MIN, ...over }), NOW).status;

test("watch status covers every state with the correct precedence", () => {
  assert.equal(at({ status: "Resolved" }, 99), "resolved");
  assert.equal(at({ status: "Resolved", escalated: true, escalationKind: "auto" }, 99), "resolved");
  assert.equal(at({ isDuplicateOf: "p" }, 99), "covered_by_primary");
  assert.equal(at({ escalated: true, escalationKind: "auto" }, 99), "auto_escalated");
  assert.equal(at({ escalated: true, escalationKind: "manual" }, 99), "manual_escalated");
  assert.equal(at({ escalated: true, escalationKind: "unknown" }, 99), "escalated_unknown");
  assert.equal(at({ escalated: true, escalationKind: null }, 99), "escalated_unknown");
  assert.equal(at({ awaitingAcknowledgement: false, status: "In progress" }, 99), "acknowledged");
  assert.equal(at({ urgency: "Normal" }, 500), "normal_not_subject");
  assert.equal(evaluateWatch(w({ createdAtMs: null }), NOW).status, "time_unknown");
});

test("timing buckets follow ESCALATION_POLICY (critical 10 min, high 20 min)", () => {
  const c = ESCALATION_POLICY.criticalAfterMinutes;
  assert.equal(at({}, 1), "awaiting");
  assert.equal(at({}, c * 0.8 - 0.1), "awaiting");
  assert.equal(at({}, c * 0.8), "approaching");
  assert.equal(at({}, c - 0.1), "approaching");
  assert.equal(at({}, c), "past_threshold");
  assert.equal(at({}, c + ESCALATION_POLICY.sweepIntervalMinutes - 0.1), "past_threshold");
  assert.equal(at({}, c + ESCALATION_POLICY.sweepIntervalMinutes), "overdue");
  const h = ESCALATION_POLICY.highAfterMinutes;
  assert.equal(at({ urgency: "High" }, c + 1), "awaiting", "high is not due at the critical threshold");
  assert.equal(at({ urgency: "High" }, h), "past_threshold");
  assert.equal(at({ urgency: "High" }, h + 30), "overdue");
});

test("SOS and critical reports are subject to the policy (no SOS special case)", () => {
  assert.equal(at({ urgency: "Critical" }, 12), "past_threshold");
});

test("watch text qualifies saved data and never invents a result", () => {
  const e = evaluateWatch(w({ createdAtMs: NOW - 3 * MIN }), NOW);
  assert.match(describeWatch(e, false), /in about 7 min/);
  assert.match(describeWatch(e, true), /saved data/);
  assert.doesNotMatch(describeWatch(e, false), /saved data/);
  const o = evaluateWatch(w({ createdAtMs: NOW - 40 * MIN }), NOW);
  assert.match(describeWatch(o, false), /may be delayed/);
  assert.match(describeWatch(evaluateWatch(w({ escalated: true, escalationKind: "unknown" }), NOW), false), /legacy/);
});

test("summarizeWatch counts loaded reports by status", () => {
  const s = summarizeWatch([w({ createdAtMs: NOW - 2 * MIN }), w({ status: "Resolved" }), w({ escalated: true, escalationKind: "auto" }), w({ urgency: "Normal" })], NOW);
  assert.equal(s.awaiting, 1);
  assert.equal(s.resolved, 1);
  assert.equal(s.auto_escalated, 1);
  assert.equal(s.normal_not_subject, 1);
  assert.equal(Object.values(s).reduce((a, b) => a + b, 0), 4);
});

// ---------------- mapping ----------------

const base = (over: Partial<Report> = {}): Report => ({
  reportId: "r1", userId: "u", category: "medical", urgency: "high", urgencyWeight: 2, description: "d",
  translatedDescription: null, originalLanguage: "en", isSOS: false, location: { lat: 1, lng: 1 }, mediaUrl: null,
  processedBy: "manual", confidenceScore: null, status: "received", assignedDashboard: "medical", isDuplicateOf: null,
  escalated: false, escalatedAt: null, createdAt: NOW, syncedAt: NOW, updatedAt: NOW, ...over,
});

test("mappers expose server-managed duplicate and escalation facts without inventing any", () => {
  const plain = mapReportLinkFields(base());
  assert.deepEqual(plain, { isDuplicateOf: null, duplicateLinkedBy: null, reviewPending: false, reviewReason: null, reviewCandidateIds: [], linkedCount: 0, escalationKind: null });
  assert.equal(mapReportLinkFields(base({ escalated: true })).escalationKind, "unknown", "legacy escalation");
  assert.equal(mapReportLinkFields(base({ escalated: true, escalationType: "auto" })).escalationKind, "auto");
  assert.equal(mapReportLinkFields(base({ escalated: true, escalationType: "manual" })).escalationKind, "manual");
  const pending = mapReportLinkFields(base({ duplicateReview: { state: "pending", reason: "ambiguous", candidateIds: ["a", "b"] } }));
  assert.ok(pending.reviewPending);
  assert.deepEqual(pending.reviewCandidateIds, ["a", "b"]);
  assert.equal(mapReportLinkFields(base({ duplicateReview: { state: "dismissed", candidateIds: ["a"] } })).reviewPending, false);
  assert.equal(mapReportLinkFields(base({ linkedReportCount: 3 })).linkedCount, 3);
  assert.equal(mapReportLinkFields(base({ linkedReportCount: -2 })).linkedCount, 0);
  const m = mapReportToMedicalIncident(base({ isDuplicateOf: "p", duplicateLinkedBy: "auto", peopleAffected: 9 }));
  const r = mapReportToRescueIncident(base({ category: "water", peopleAffected: 9 }));
  assert.equal(m.isDuplicateOf, "p");
  assert.equal(m.peopleAffected, 9, "a link never changes the displayed people count");
  assert.equal(r.people, 9);
});

// ---------------- sweep client ----------------

const res = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test("triggerSweep: ran / skipped / failed, with one token refresh on 401", async () => {
  const forced: boolean[] = [];
  const deps = (responses: Response[]) => ({
    getToken: async (f: boolean) => { forced.push(f); return "tok"; },
    fetchImpl: async () => responses.shift() as Response,
  });
  const ran = await triggerSweep(deps([res(200, { ran: true, ok: true, processing: { linked: 2, reviewFlagged: 1 }, escalation: { escalated: 3 } })]), () => 5);
  assert.deepEqual(ran, { kind: "ran", escalated: 3, linked: 2, flagged: 1, atMs: 5, moreWaiting: false });
  assert.equal((await triggerSweep(deps([res(200, { ran: false, reason: "throttled" })]), () => 1)).kind, "skipped");
  forced.length = 0;
  const retried = await triggerSweep(deps([res(401, {}), res(200, { ran: true })]), () => 1);
  assert.equal(retried.kind, "ran");
  assert.deepEqual(forced, [false, true]);
  assert.equal((await triggerSweep(deps([res(500, { ok: false })]), () => 1)).kind, "failed");
  const off = await triggerSweep(deps([res(503, { ok: false })]), () => 1);
  assert.ok(off.kind === "failed" && /not configured/.test(off.message));
  assert.equal((await triggerSweep({ getToken: async () => null, fetchImpl: async () => res(200, {}) })).kind, "failed");
  assert.equal((await triggerSweep({ getToken: async () => "t", fetchImpl: async () => { throw new Error("net"); } })).kind, "failed");
});

test("the backup runs only when online and visible, about every five minutes", () => {
  const every = SWEEP_POLICY.dashboardIntervalMs;
  assert.equal(every, 5 * 60_000);
  assert.equal(shouldRunBackup({ nowMs: 10, lastAttemptMs: null, online: true, visible: true }), true);
  assert.equal(shouldRunBackup({ nowMs: 10, lastAttemptMs: null, online: false, visible: true }), false);
  assert.equal(shouldRunBackup({ nowMs: 10, lastAttemptMs: null, online: true, visible: false }), false);
  assert.equal(shouldRunBackup({ nowMs: every - 1, lastAttemptMs: 0, online: true, visible: true }), false);
  assert.equal(shouldRunBackup({ nowMs: every, lastAttemptMs: 0, online: true, visible: true }), true);
  assert.ok(jitteredInterval(() => 0) >= every * 0.9 - 1 && jitteredInterval(() => 1) <= every * 1.1 + 1);
  assert.match(describeBackup({ status: "idle", outcome: null }, NOW), /No backup check/);
  assert.match(describeBackup({ status: "failed", outcome: { kind: "failed", message: "x", atMs: NOW } }, NOW), /failed/);
});

test("duplicate review client: only the action and a server-suggested id are sent; one 401 retry; errors throw", async () => {
  const sent: Array<{ url: string; body: string }> = [];
  const ok = { getToken: async () => "t", fetchImpl: async (url: string, init: RequestInit) => { sent.push({ url, body: String(init.body) }); return res(200, {}); } };
  await performDuplicateReview("r/1", confirmDuplicatePayload("p1"), ok);
  assert.equal(sent[0].url, "/api/reports/r%2F1/duplicate");
  assert.deepEqual(JSON.parse(sent[0].body), { action: "confirm", primaryId: "p1" });
  assert.deepEqual(confirmDuplicatePayload(), { action: "confirm" });
  const bad = { getToken: async () => "t", fetchImpl: async () => res(409, { error: "nope" }) };
  await assert.rejects(performDuplicateReview("r", { action: "dismiss" }, bad), /changed/);
  // payloads built by the client are accepted by the real server parser
  for (const p of [confirmDuplicatePayload("p1"), { action: "dismiss" }, { action: "unlink" }]) assert.ok(parseReviewBody(p).ok);
});
