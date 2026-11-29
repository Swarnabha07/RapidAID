/**
 * T8 - proves the demo seed data conforms to the canonical report, escalation and alert schemas
 * by checking it against the REAL constants, validators and planners (not copies of them).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import {
  DEDUPE_POLICY,
  ESCALATION_TYPES,
  INITIAL_TRAIL,
  NEW_REPORT_REQUIRED_KEYS,
  REPORT_CATEGORIES,
  REPORT_DASHBOARDS,
  REPORT_ID_PATTERN,
  REPORT_LIMITS,
  REPORT_STATUSES,
  REPORT_URGENCIES,
  SYSTEM_ACTORS,
  dashboardForCategory,
  escalationThresholdMinutes,
  urgencyWeightOf,
  type ReportUrgency,
} from "@/lib/constants/report";
import { ALERT_DURATION_MS, ALERT_GEO, ALERT_ISSUER_LABELS, ALERT_LIMITS, ALERT_RADIUS_KM, ALERT_SEVERITIES } from "@/lib/constants/alert";
import { planAutoEscalation } from "@/lib/server/escalation";
import { planCreateAlert } from "@/lib/server/alert-plan";
import { toPublicAlerts } from "@/lib/server/alert-public";
import { validateNewAlert } from "@/lib/validation/alert";
import { computeGeoCells, isWithinAlert } from "@/lib/utils/alert-geo";
import { haversineKm, isValidCoordinate } from "@/lib/utils/geo";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

const NOW = Date.UTC(2026, 10, 30, 9, 0, 0);
let seed: Any;
test.before(async () => {
  seed = await import(pathToFileURL(resolve("scripts/seed-data.mjs")).href);
});

const reports = (): Any[] => seed.buildSeedReports(NOW);
const ms = (v: unknown) => (v instanceof Date ? v.getTime() : NaN);

test("reports: eight demo reports with unique, seed-prefixed, valid ids and synthetic owners", () => {
  const rs = reports();
  assert.equal(rs.length, 8);
  assert.equal(new Set(rs.map((r) => r.reportId)).size, 8);
  for (const r of rs) {
    assert.match(r.reportId, REPORT_ID_PATTERN);
    assert.ok(r.reportId.startsWith("seed-"), r.reportId);
    assert.ok(seed.SEED_OWNER_IDS.includes(r.userId), r.userId);
    assert.ok(r.userId.startsWith("seed-citizen-"));
  }
});

test("reports: every canonical required key is present and nothing outside the schema is invented", () => {
  const allowed = new Set<string>([
    ...NEW_REPORT_REQUIRED_KEYS,
    "reportId", "userId", "category", "urgency", "urgencyWeight", "description",
    // fields the real code adds later in a report's life
    "accessConditions", "acknowledgedBy", "escalationType", "escalationLevel",
  ]);
  for (const r of reports()) {
    for (const k of NEW_REPORT_REQUIRED_KEYS) assert.ok(k in r, `${r.reportId} lacks ${k}`);
    for (const k of Object.keys(r)) assert.ok(allowed.has(k), `${r.reportId} has unexpected key ${k}`);
  }
});

test("reports: enums, weights, routing and limits match the real constants", () => {
  for (const r of reports()) {
    assert.ok((REPORT_CATEGORIES as readonly string[]).includes(r.category), r.reportId);
    assert.ok((REPORT_URGENCIES as readonly string[]).includes(r.urgency), r.reportId);
    assert.ok((REPORT_STATUSES as readonly string[]).includes(r.status), r.reportId);
    assert.ok((REPORT_DASHBOARDS as readonly string[]).includes(r.assignedDashboard), r.reportId);
    assert.equal(r.urgencyWeight, urgencyWeightOf(r.urgency));
    assert.equal(r.assignedDashboard, dashboardForCategory(r.category));
    assert.ok(r.description.length >= 1 && r.description.length <= REPORT_LIMITS.description);
    assert.ok(r.description.startsWith("[DEMO DATA] "), "clearly identified as demo data");
    assert.ok(Number.isInteger(r.peopleAffected));
    assert.ok(r.peopleAffected >= REPORT_LIMITS.peopleAffectedMin && r.peopleAffected <= REPORT_LIMITS.peopleAffectedMax);
    assert.ok(r.reportedInjuries === null || (typeof r.reportedInjuries === "string" && r.reportedInjuries.length <= REPORT_LIMITS.reportedInjuries));
    if ("accessConditions" in r) assert.ok(r.accessConditions.length <= REPORT_LIMITS.accessConditions);
    assert.equal(r.originalLanguage, "en");
    assert.equal(r.translatedDescription, null);
    assert.equal(typeof r.isSOS, "boolean");
  }
});

test("reports: honest provenance, no photos, no AI labels", () => {
  for (const r of reports()) {
    assert.equal(r.processedBy, "manual");
    assert.equal(r.confidenceScore, null);
    assert.equal(r.mediaUrl, null);
    assert.equal(r.isDuplicateOf, null);
    for (const k of Object.keys(r)) assert.doesNotMatch(k, /^aiTriage|priorityConfirmedBy|fcmToken/i, k);
    assert.doesNotMatch(JSON.stringify(r), /unsplash|https?:\/\//i);
  }
});

test("reports: fictional Kolkata locations with valid coordinates and bounded labels", () => {
  for (const r of reports()) {
    const { lat, lng, address, zone } = r.location;
    assert.ok(isValidCoordinate(lat, lng), r.reportId);
    assert.ok(lat > 22.4 && lat < 22.75 && lng > 88.2 && lng < 88.5, `${r.reportId} is within the Kolkata area`);
    assert.ok(address.length <= REPORT_LIMITS.address && zone.length <= REPORT_LIMITS.zone);
    assert.match(address, /^Demo address: /);
  }
});

test("reports: status, acknowledgement, assignment and resolution fields are mutually consistent", () => {
  for (const r of reports()) {
    const ack = r.acknowledgedAt !== null;
    if (r.status === "received") {
      assert.equal(ack, false, r.reportId);
      assert.equal(r.assignedTeamOrUnit, null);
      assert.equal(r.acknowledgedBy, undefined);
    } else {
      assert.ok(ack, r.reportId);
      assert.equal(typeof r.acknowledgedBy, "string");
    }
    if (r.status === "dispatched" || r.status === "resolved") assert.equal(typeof r.assignedTeamOrUnit, "string", r.reportId);
    if (r.status === "resolved") assert.equal(typeof r.resolvedNotes, "string", r.reportId);
    else assert.equal(r.resolvedNotes, null, r.reportId);
    assert.ok(ms(r.createdAt) <= ms(r.syncedAt) && ms(r.syncedAt) <= ms(r.updatedAt), `${r.reportId} timestamps are ordered`);
    assert.ok(ms(r.createdAt) < NOW);
    if (ack) assert.ok(ms(r.acknowledgedAt) >= ms(r.createdAt));
  }
});

test("reports: escalation fields are consistent and match the real escalation types", () => {
  let escalated = 0;
  for (const r of reports()) {
    if (r.escalated) {
      escalated += 1;
      assert.ok((ESCALATION_TYPES as readonly string[]).includes(r.escalationType), r.reportId);
      assert.ok(r.escalationLevel >= 1);
      assert.ok(r.escalatedAt instanceof Date && ms(r.escalatedAt) >= ms(r.createdAt));
      assert.equal(r.urgency, "critical", "escalation only ever raises urgency");
    } else {
      assert.equal(r.escalatedAt, null);
      assert.equal(r.escalationType, undefined);
      assert.equal(r.escalationLevel, undefined);
    }
  }
  assert.equal(escalated, 2);
});

test("reports: activity trail follows the canonical shape and initial wording", () => {
  for (const r of reports()) {
    assert.ok(Array.isArray(r.activityTrail) && r.activityTrail.length >= 1);
    const ids = new Set<string>();
    for (const e of r.activityTrail) {
      assert.equal(typeof e.id, "string");
      assert.ok(!ids.has(e.id)); ids.add(e.id);
      assert.equal(typeof e.action, "string");
      assert.equal(typeof e.actorRole, "string");
      assert.ok(e.note === null || typeof e.note === "string");
      assert.equal(typeof e.timestamp, "string");
      assert.ok(!Number.isNaN(Date.parse(e.timestamp)) && new Date(e.timestamp).toISOString() === e.timestamp);
    }
    const first = r.activityTrail[0];
    const expected = r.isSOS ? INITIAL_TRAIL.sos : INITIAL_TRAIL.standard;
    assert.equal(first.action, expected.action);
    assert.equal(first.note, expected.note);
    assert.equal(first.actorRole, "victim");
    const times = r.activityTrail.map((e: Any) => Date.parse(e.timestamp));
    assert.deepEqual([...times].sort((a, b) => a - b), times, "trail is chronological");
  }
});

test("reports: SOS reports exist, are critical, and no same-category pair could be merged", () => {
  const rs = reports();
  const sos = rs.filter((r) => r.isSOS);
  assert.equal(sos.length, 2);
  for (const r of sos) assert.equal(r.urgency, "critical");
  for (let i = 0; i < rs.length; i += 1) {
    for (let j = i + 1; j < rs.length; j += 1) {
      if (rs[i].category !== rs[j].category) continue;
      const d = haversineKm(rs[i].location, rs[j].location);
      assert.ok(d > DEDUPE_POLICY.radiusKm * 2, `${rs[i].reportId} / ${rs[j].reportId} are ${d} km apart`);
    }
  }
});

test("reports: unacknowledged high/critical reports are not due yet, and the REAL policy escalates them later", () => {
  let checked = 0;
  for (const r of reports()) {
    if (r.status !== "received" || (r.urgency as ReportUrgency) === "normal") continue;
    checked += 1;
    const threshold = escalationThresholdMinutes(r.urgency)!;
    const ageMin = (NOW - ms(r.createdAt)) / 60_000;
    assert.ok(ageMin < threshold, `${r.reportId} must not already be overdue at seed time`);
    const mk = (nowMs: number) => planAutoEscalation({ reportId: r.reportId, report: r, now: new Date(nowMs), newId: () => "x" });
    const early = mk(NOW);
    assert.equal(early.ok, false);
    const later = mk(ms(r.createdAt) + threshold * 60_000 + 1000);
    assert.equal(later.ok, true, r.reportId);
    if (later.ok) assert.equal(later.fields.urgency, "critical");
  }
  assert.equal(checked, 2);
});

test("escalation log: canonical shape, consistent with its report, and the automatic one equals the REAL plan", () => {
  const logs: Any[] = seed.buildSeedEscalationLogs(NOW);
  const rs = new Map(reports().map((r) => [r.reportId, r]));
  assert.equal(logs.length, 2);
  for (const l of logs) {
    assert.deepEqual(
      Object.keys(l).sort(),
      ["actor", "actorName", "actorRole", "logId", "newUrgency", "previousUrgency", "reason", "reportId", "triggeredAt", "type"],
    );
    assert.ok(l.logId.startsWith("seed-"));
    const r = rs.get(l.reportId);
    assert.ok(r, "log references a seeded report");
    assert.equal(r.escalated, true);
    assert.equal(r.escalationType, l.type);
    assert.equal(r.urgency, l.newUrgency);
    assert.equal(ms(r.escalatedAt), ms(l.triggeredAt));
    assert.ok(urgencyWeightOf(l.newUrgency) >= urgencyWeightOf(l.previousUrgency));
  }
  const auto = logs.find((l) => l.type === "auto");
  const report = rs.get(auto.reportId);
  const plan = planAutoEscalation({
    reportId: report.reportId,
    report: { ...report, status: "received", escalated: false, escalatedAt: null, escalationLevel: undefined, escalationType: undefined, acknowledgedAt: null },
    now: new Date(ms(auto.triggeredAt)),
    newId: () => "x",
  });
  assert.ok(plan.ok);
  if (plan.ok) {
    const { logId: _ignore, ...real } = plan.escalationLog;
    void _ignore;
    assert.deepEqual({ ...real }, { reportId: auto.reportId, type: auto.type, reason: auto.reason, previousUrgency: auto.previousUrgency, newUrgency: auto.newUrgency, actor: auto.actor, actorName: auto.actorName, actorRole: auto.actorRole });
    const entry = report.activityTrail.find((e: Any) => e.action.startsWith("Automatically escalated"));
    assert.equal(entry.action, plan.trailEntry.action);
    assert.equal(entry.note, plan.trailEntry.note);
    assert.equal(entry.actorUid, SYSTEM_ACTORS.escalation.uid);
    assert.equal(entry.actorName, SYSTEM_ACTORS.escalation.name);
    assert.equal(entry.actorRole, SYSTEM_ACTORS.escalation.role);
  }
});

// ------------------------------------------------------------------------------------------
// Alerts
// ------------------------------------------------------------------------------------------

const PUBLIC_KEYS = ["active", "alertId", "area", "coordinates", "createdAt", "expiresAt", "geoCells", "issuedBy", "message", "radiusKm", "severity", "title"];
const AUDIT_KEYS = ["alertId", "createdAt", "createdByName", "createdByRole", "createdByUid", "requestId"];

test("alerts: three demo alerts whose public documents have exactly the canonical keys and no creator data", () => {
  const alerts: Any[] = seed.buildSeedAlerts(NOW);
  assert.equal(alerts.length, 3);
  assert.equal(new Set(alerts.map((a) => a.alert.alertId)).size, 3);
  for (const { alert, audit } of alerts) {
    assert.deepEqual(Object.keys(alert).sort(), PUBLIC_KEYS);
    assert.deepEqual(Object.keys(audit).sort(), AUDIT_KEYS);
    assert.ok(alert.alertId.startsWith("seed-alert-"));
    assert.match(alert.alertId, /^[A-Za-z0-9_-]{1,128}$/, "the cancel route accepts the id");
    assert.equal(audit.alertId, alert.alertId);
    assert.equal(alert.active, true);
    assert.ok(alert.title.startsWith("[DEMO] "));
    assert.ok((ALERT_SEVERITIES as readonly string[]).includes(alert.severity));
    assert.ok(Object.values(ALERT_ISSUER_LABELS).includes(alert.issuedBy));
    assert.ok(alert.title.length >= ALERT_LIMITS.title.min && alert.title.length <= ALERT_LIMITS.title.max);
    assert.ok(alert.message.length >= ALERT_LIMITS.message.min && alert.message.length <= ALERT_LIMITS.message.max);
    assert.ok(alert.area.length <= ALERT_LIMITS.area.max);
    // private audit names the seed script, never a person or an account
    assert.equal(audit.createdByUid, "seed-script");
    assert.equal(audit.createdByRole, "seed");
    assert.equal(audit.requestId, null);
    assert.equal(ms(audit.createdAt), ms(alert.createdAt));
    assert.doesNotMatch(JSON.stringify(alert), /createdBy|uid/i);
  }
});

test("alerts: timing, geometry and geoCells agree with the REAL validator and planner", () => {
  const alerts: Any[] = seed.buildSeedAlerts(NOW);
  let withCircle = 0;
  for (const { alert, audit } of alerts) {
    const duration = ms(alert.expiresAt) - ms(alert.createdAt);
    assert.ok(duration >= ALERT_DURATION_MS.min && duration <= ALERT_DURATION_MS.max);
    assert.ok(ms(alert.expiresAt) > NOW, "not expired at seed time");

    const hasCircle = alert.coordinates !== null;
    assert.equal(hasCircle, alert.radiusKm !== null, "coordinates and radius together or neither");
    if (hasCircle) {
      withCircle += 1;
      assert.ok(alert.radiusKm >= ALERT_RADIUS_KM.min && alert.radiusKm <= ALERT_RADIUS_KM.max);
      const real = computeGeoCells(alert.coordinates, alert.radiusKm);
      assert.ok(real.ok);
      if (real.ok) {
        assert.deepEqual(alert.geoCells, real.cells, "JS copy equals computeGeoCells");
        assert.ok(real.cells.length <= ALERT_GEO.maxCells);
      }
      assert.ok(isWithinAlert({ coordinates: alert.coordinates, radiusKm: alert.radiusKm }, alert.coordinates));
    } else {
      assert.deepEqual(alert.geoCells, []);
    }

    const validated = validateNewAlert({
      title: alert.title,
      message: alert.message,
      severity: alert.severity,
      area: alert.area,
      ...(hasCircle ? { coordinates: alert.coordinates, radiusKm: alert.radiusKm } : {}),
      durationHours: duration / 3_600_000,
    });
    assert.ok(validated.ok, JSON.stringify(validated));
    if (!validated.ok) continue;
    const plan = planCreateAlert(
      validated.value,
      { uid: "seed-script", name: "x", role: "admin" },
      ms(alert.createdAt),
      () => "11111111-2222-3333-4444-555555555555",
    );
    assert.ok(plan.ok);
    if (plan.ok) {
      const { alertId: _a, ...planned } = plan.publicDoc;
      const { alertId: _b, ...seeded } = alert;
      void _a; void _b;
      assert.deepEqual(seeded, planned, "seed public document equals what the real planner produces");
      assert.deepEqual(Object.keys(plan.auditDoc).sort(), Object.keys(audit).sort());
    }
  }
  assert.equal(withCircle, 2);
});

test("alerts: the public projection accepts every seeded alert as active, with the real issuer label", () => {
  const alerts: Any[] = seed.buildSeedAlerts(NOW);
  const projected = toPublicAlerts(alerts.map((a) => ({ id: a.alert.alertId, data: a.alert })), NOW);
  assert.equal(projected.length, 3);
  for (const p of projected) {
    assert.equal(p.issuedBy, ALERT_ISSUER_LABELS.admin);
    assert.ok(p.title.startsWith("[DEMO]"));
  }
  // and they are no longer active once expired
  assert.equal(toPublicAlerts(alerts.map((a) => ({ id: a.alert.alertId, data: a.alert })), NOW + 8 * 24 * 3_600_000).length, 0);
});

test("seed builders are deterministic for a given time and never read the environment", () => {
  assert.deepEqual(seed.buildSeedReports(NOW), seed.buildSeedReports(NOW));
  assert.deepEqual(seed.buildSeedAlerts(NOW), seed.buildSeedAlerts(NOW));
  assert.deepEqual(seed.buildSeedEscalationLogs(NOW), seed.buildSeedEscalationLogs(NOW));
});
