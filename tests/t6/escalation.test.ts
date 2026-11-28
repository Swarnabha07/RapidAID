import test from "node:test";
import assert from "node:assert/strict";
import { ESCALATION_POLICY, SYSTEM_ACTORS } from "@/lib/constants/report";
import { autoEscalationLogId, planAutoEscalation } from "@/lib/server/escalation";
import { planReportAction } from "@/lib/server/report-security";
import { MIN, NOW, newId, report } from "./helpers";

const plan = (over: Record<string, unknown>, ageMin: number, id = "r1") =>
  planAutoEscalation({
    reportId: id,
    report: report({ createdAt: NOW - ageMin * MIN, ...over }),
    now: new Date(NOW),
    newId,
  });

test("thresholds: critical 10 min, high 20 min, measured from createdAt (boundary inclusive)", () => {
  assert.equal(plan({ urgency: "critical" }, ESCALATION_POLICY.criticalAfterMinutes).ok, true);
  const early = plan({ urgency: "critical" }, ESCALATION_POLICY.criticalAfterMinutes - 0.01);
  assert.deepEqual(early, { ok: false, reason: "not_due" });
  assert.equal(plan({ urgency: "high" }, ESCALATION_POLICY.highAfterMinutes).ok, true);
  assert.deepEqual(plan({ urgency: "high" }, 19.9), { ok: false, reason: "not_due" });
  // a high report is NOT due at the critical threshold
  assert.deepEqual(plan({ urgency: "high" }, 10), { ok: false, reason: "not_due" });
});

test("high becomes critical; critical stays critical; urgency never drops", () => {
  const h = plan({ urgency: "high", urgencyWeight: 2 }, 25);
  assert.ok(h.ok);
  if (h.ok) {
    assert.equal(h.fields.urgency, "critical");
    assert.equal(h.fields.urgencyWeight, 3);
    assert.equal(h.escalationLog.previousUrgency, "high");
    assert.equal(h.escalationLog.newUrgency, "critical");
    assert.match(h.trailEntry.action, /to CRITICAL/);
  }
  const c = plan({ urgency: "critical", urgencyWeight: 3 }, 12);
  assert.ok(c.ok);
  if (c.ok) {
    assert.equal(c.fields.urgency, "critical");
    assert.equal(c.escalationLog.previousUrgency, "critical");
    assert.match(c.trailEntry.action, /still CRITICAL/);
  }
});

test("records type auto, system actor, deterministic log id, level increment", () => {
  const p = plan({ urgency: "high" }, 30, "abc12345");
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal(p.logId, autoEscalationLogId("abc12345"));
  assert.equal(p.logId, "auto_abc12345");
  assert.equal(p.escalationLog.logId, p.logId);
  assert.equal(p.escalationLog.type, "auto");
  assert.equal(p.escalationLog.actor, "system_timeout");
  assert.equal(p.escalationLog.actorRole, "system");
  assert.equal(p.fields.escalationType, "auto");
  assert.equal(p.fields.escalated, true);
  assert.equal(p.incrementEscalationLevel, true);
  assert.equal(p.trailEntry.actorUid, SYSTEM_ACTORS.escalation.uid);
  assert.equal(p.trailEntry.timestamp, new Date(NOW).toISOString());
  // the plan never touches status, assignment or people counts
  for (const k of ["status", "assignedTeamOrUnit", "peopleAffected", "isDuplicateOf"]) assert.ok(!(k in p.fields));
});

test("exclusions: normal, acknowledged, assigned, resolved, already escalated, linked duplicates", () => {
  assert.deepEqual(plan({ urgency: "normal" }, 500), { ok: false, reason: "not_subject" });
  assert.deepEqual(plan({ urgency: "critical", status: "in_progress" }, 60), { ok: false, reason: "not_received" });
  assert.deepEqual(plan({ urgency: "critical", status: "dispatched" }, 60), { ok: false, reason: "not_received" });
  assert.deepEqual(plan({ urgency: "critical", status: "resolved" }, 60), { ok: false, reason: "resolved" });
  assert.deepEqual(plan({ urgency: "critical", escalated: true }, 60), { ok: false, reason: "already_escalated" });
  assert.deepEqual(plan({ urgency: "critical", escalationLevel: 1 }, 60), { ok: false, reason: "already_escalated" });
  assert.deepEqual(plan({ urgency: "high", isDuplicateOf: "primary1" }, 60), { ok: false, reason: "linked_duplicate" });
});

test("SOS reports remain eligible", () => {
  const p = plan({ urgency: "critical", isSOS: true }, 11);
  assert.ok(p.ok);
});

test("invalid / legacy documents are skipped, not thrown on", () => {
  assert.deepEqual(plan({ urgency: "critical", escalated: undefined }, 60), { ok: false, reason: "invalid_report" });
  assert.deepEqual(plan({ urgency: "urgent!" }, 60), { ok: false, reason: "invalid_report" });
  assert.deepEqual(plan({ urgency: "critical", createdAt: undefined }, 0), { ok: false, reason: "invalid_time" });
  assert.deepEqual(plan({ urgency: "critical", createdAt: "garbage" }, 0), { ok: false, reason: "invalid_time" });
});

test("manual then automatic: a manual escalation blocks the automatic one", () => {
  const manual = planReportAction({
    reportId: "r1",
    report: report({ urgency: "high", createdAt: NOW - 30 * MIN }),
    actor: { uid: "u", role: "medical", name: "Nurse" },
    body: { action: "escalate", urgency: "critical", reason: "Worsening" },
    now: new Date(NOW),
    newId,
  });
  assert.ok(manual.ok);
  if (!manual.ok) return;
  assert.equal(manual.fields.escalationType, "manual");
  const after = { ...report({ createdAt: NOW - 30 * MIN }), ...manual.fields, escalationLevel: 1 };
  assert.deepEqual(planAutoEscalation({ reportId: "r1", report: after, now: new Date(NOW), newId }), {
    ok: false,
    reason: "already_escalated",
  });
});

test("automatic then manual: a responder can still escalate further (existing path unchanged)", () => {
  const auto = plan({ urgency: "high" }, 30);
  assert.ok(auto.ok);
  if (!auto.ok) return;
  const after = report({ ...auto.fields, escalationLevel: 1, urgency: "critical", urgencyWeight: 3 });
  const manual = planReportAction({
    reportId: "r1",
    report: after,
    actor: { uid: "u", role: "admin", name: "Admin" },
    body: { action: "escalate", urgency: "critical", reason: "Still waiting" },
    now: new Date(NOW),
    newId,
  });
  assert.ok(manual.ok);
  // and a responder can never lower it
  const lower = planReportAction({
    reportId: "r1",
    report: after,
    actor: { uid: "u", role: "admin", name: "Admin" },
    body: { action: "escalate", urgency: "high", reason: "Lowering" },
    now: new Date(NOW),
    newId,
  });
  assert.equal(lower.ok, false);
});

test("the automatic plan does not depend on any responder identity or role", () => {
  const p = plan({ urgency: "critical" }, 15);
  assert.ok(p.ok);
  if (p.ok) assert.notEqual(p.trailEntry.actorRole, "medical");
});
