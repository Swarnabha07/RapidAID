/**
 * T8 - seed data for a DEVELOPMENT Firebase project. Pure builders: no I/O, no network, no
 * environment access. `scripts/seed-firestore.mjs` does the writing; `tests/t8/seed-conformance`
 * checks these builders against the canonical constants, validators and geo helpers.
 *
 * Rules every record here follows:
 *  - Clearly simulated: every id starts with "seed-", every report description starts with
 *    "[DEMO DATA]" and every alert title starts with "[DEMO]". Fictional Kolkata coordinates,
 *    no real people, no real addresses, no photos.
 *  - Canonical schema (lib/constants/report.ts, lib/validation/report.ts, lib/constants/alert.ts,
 *    lib/server/alert-plan.ts, lib/server/escalation.ts, lib/server/report-security.ts).
 *  - Honest provenance: no AI ran, so processedBy is "manual" and confidenceScore is null. There
 *    are no AI triage labels or "AI confirmed" fields.
 *  - Owners are synthetic ids that match no Firebase Authentication account. Responders can read
 *    every report; no citizen account can read these (by design, see POST_T8_HANDOFF.md).
 *  - Time-relative: timestamps are computed from `nowMs`, so seed shortly before a demo.
 */

export const SEED_PREFIX = "seed";
export const REPORT_DEMO_TAG = "[DEMO DATA]";
export const ALERT_DEMO_TAG = "[DEMO]";
export const SEED_SOURCE_NOTE = "Simulated demo record from scripts/seed-firestore.mjs";

const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** Synthetic report owners. They are not Firebase Authentication uids. */
export const SEED_OWNER_IDS = [
  "seed-citizen-001",
  "seed-citizen-002",
  "seed-citizen-003",
  "seed-citizen-004",
  "seed-citizen-005",
];

/** Fictional responder identity used on the demo trail entries (not an account). */
const DEMO_MEDICAL = { uid: "seed-demo-medical", name: "Demo medical responder", role: "medical" };
const DEMO_RESCUE = { uid: "seed-demo-rescue", name: "Demo rescue responder", role: "rescue" };
/** Same identity the real automatic escalation uses (SYSTEM_ACTORS.escalation). */
const SYSTEM_ESCALATION = { uid: "system_timeout", name: "RapidAID escalation policy", role: "system" };

const ago = (nowMs, minutes) => new Date(nowMs - minutes * MIN);
const iso = (nowMs, minutes) => new Date(nowMs - minutes * MIN).toISOString();

function trailEntry(id, action, actor, note, timestamp) {
  return {
    id,
    action,
    actorRole: actor.role,
    ...(actor.uid ? { actorUid: actor.uid } : {}),
    ...(actor.name ? { actorName: actor.name } : {}),
    note,
    timestamp,
  };
}

/**
 * Eight demo reports: four medical (medical dashboard) and four other categories (rescue
 * dashboard). Two are SOS reports; SOS reports are never deduplicated or merged. Same-category
 * reports are more than 0.5 km apart, so the duplicate sweep has nothing to link.
 *
 * Two reports are still unacknowledged on purpose, so a real sweep demonstrates the escalation
 * policy: `seed-rep-med-002` (critical, due about 6 minutes after seeding) and
 * `seed-rep-res-002` (high, due about 8 minutes after seeding).
 */
export function buildSeedReports(nowMs) {
  const base = (o) => ({
    translatedDescription: null,
    originalLanguage: "en",
    mediaUrl: null,
    processedBy: "manual",
    confidenceScore: null,
    isDuplicateOf: null,
    escalated: false,
    escalatedAt: null,
    assignedTeamOrUnit: null,
    acknowledgedAt: null,
    resolvedNotes: null,
    reportedInjuries: null,
    ...o,
  });

  return [
    // --- medical dashboard ---------------------------------------------------------------
    base({
      reportId: "seed-rep-med-001",
      userId: SEED_OWNER_IDS[0],
      category: "medical",
      urgency: "critical",
      urgencyWeight: 3,
      description: `${REPORT_DEMO_TAG} Person trapped under fallen shelving in a market hall, breathing but in severe pain.`,
      isSOS: true,
      location: { lat: 22.5726, lng: 88.3639, address: "Demo address: Market Hall B", zone: "Zone A - Central" },
      status: "in_progress",
      assignedDashboard: "medical",
      escalated: true,
      escalatedAt: ago(nowMs, 25),
      escalationType: "manual",
      escalationLevel: 1,
      createdAt: ago(nowMs, 40),
      syncedAt: ago(nowMs, 39),
      updatedAt: ago(nowMs, 15),
      assignedTeamOrUnit: "Demo Medic Unit 1",
      acknowledgedAt: ago(nowMs, 20),
      acknowledgedBy: DEMO_MEDICAL.name,
      peopleAffected: 1,
      reportedInjuries: "Crush injury, severe pain",
      activityTrail: [
        trailEntry("seed-act-m1-1", "⚡ Emergency SOS Triggered", { role: "victim" }, "Instant SOS beacon", iso(nowMs, 40)),
        trailEntry("seed-act-m1-2", "Escalated to CRITICAL", DEMO_MEDICAL, "Simulated demo escalation by a responder.", iso(nowMs, 25)),
        trailEntry("seed-act-m1-3", "Incident acknowledged", DEMO_MEDICAL, "Acknowledgement confirmed by coordinator", iso(nowMs, 20)),
        trailEntry("seed-act-m1-4", "Unit assigned: Demo Medic Unit 1", DEMO_MEDICAL, "Assigned to Demo Medic Unit 1", iso(nowMs, 15)),
      ],
    }),
    base({
      // Unacknowledged and CRITICAL: the sweep escalates it 10 minutes after createdAt.
      reportId: "seed-rep-med-002",
      userId: SEED_OWNER_IDS[1],
      category: "medical",
      urgency: "critical",
      urgencyWeight: 3,
      description: `${REPORT_DEMO_TAG} Elderly resident with severe breathing difficulty after a power cut stopped a home oxygen machine.`,
      isSOS: false,
      location: { lat: 22.59, lng: 88.39, address: "Demo address: Apartment 3B, Tower 2", zone: "Zone A - Central" },
      status: "received",
      assignedDashboard: "medical",
      createdAt: ago(nowMs, 4),
      syncedAt: ago(nowMs, 3),
      updatedAt: ago(nowMs, 3),
      peopleAffected: 1,
      reportedInjuries: "Severe breathing difficulty",
      activityTrail: [trailEntry("seed-act-m2-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 4))],
    }),
    base({
      reportId: "seed-rep-med-003",
      userId: SEED_OWNER_IDS[2],
      category: "medical",
      urgency: "high",
      urgencyWeight: 2,
      description: `${REPORT_DEMO_TAG} Deep cut on the forearm from broken glass, bleeding slowed with a cloth bandage.`,
      isSOS: false,
      location: { lat: 22.55, lng: 88.35, address: "Demo address: Bridge Road junction", zone: "Zone B - Lowlands" },
      status: "dispatched",
      assignedDashboard: "medical",
      createdAt: ago(nowMs, 55),
      syncedAt: ago(nowMs, 54),
      updatedAt: ago(nowMs, 20),
      assignedTeamOrUnit: "Demo Triage Van 3",
      acknowledgedAt: ago(nowMs, 35),
      acknowledgedBy: DEMO_MEDICAL.name,
      peopleAffected: 2,
      reportedInjuries: "Laceration, bleeding controlled",
      activityTrail: [
        trailEntry("seed-act-m3-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 55)),
        trailEntry("seed-act-m3-2", "Incident acknowledged", DEMO_MEDICAL, "Acknowledgement confirmed by coordinator", iso(nowMs, 35)),
        trailEntry("seed-act-m3-3", "Unit assigned: Demo Triage Van 3", DEMO_MEDICAL, "Assigned to Demo Triage Van 3", iso(nowMs, 20)),
      ],
    }),
    base({
      reportId: "seed-rep-med-004",
      userId: SEED_OWNER_IDS[3],
      category: "medical",
      urgency: "normal",
      urgencyWeight: 1,
      description: `${REPORT_DEMO_TAG} Person without regular medication for two days, stable and able to walk, asks for a supply.`,
      isSOS: false,
      location: { lat: 22.61, lng: 88.37, address: "Demo address: Lane 7, East Colony", zone: "Zone C - Harbor" },
      status: "received",
      assignedDashboard: "medical",
      createdAt: ago(nowMs, 80),
      syncedAt: ago(nowMs, 79),
      updatedAt: ago(nowMs, 79),
      peopleAffected: 1,
      reportedInjuries: "Regular medication ran out",
      activityTrail: [trailEntry("seed-act-m4-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 80))],
    }),

    // --- rescue dashboard ----------------------------------------------------------------
    base({
      reportId: "seed-rep-res-001",
      userId: SEED_OWNER_IDS[0],
      category: "water",
      urgency: "critical",
      urgencyWeight: 3,
      description: `${REPORT_DEMO_TAG} Water rising fast in a ground-floor home; a family is waiting on the upper floor.`,
      isSOS: true,
      location: { lat: 22.54, lng: 88.33, address: "Demo address: Block 14, Riverside Flats", zone: "Zone B - Lowlands" },
      status: "in_progress",
      assignedDashboard: "rescue",
      escalated: true,
      escalatedAt: ago(nowMs, 50),
      escalationType: "auto",
      escalationLevel: 1,
      createdAt: ago(nowMs, 60),
      syncedAt: ago(nowMs, 59),
      updatedAt: ago(nowMs, 30),
      acknowledgedAt: ago(nowMs, 30),
      acknowledgedBy: DEMO_RESCUE.name,
      peopleAffected: 5,
      accessConditions: "Flooded street; only reachable by boat in this simulation.",
      activityTrail: [
        trailEntry("seed-act-r1-1", "⚡ Emergency SOS Triggered", { role: "victim" }, "Instant SOS beacon", iso(nowMs, 60)),
        trailEntry(
          "seed-act-r1-2",
          "Automatically escalated (still CRITICAL)",
          SYSTEM_ESCALATION,
          "No acknowledgement within 10 minutes of the report (policy for critical reports).",
          iso(nowMs, 50),
        ),
        trailEntry("seed-act-r1-3", "Incident acknowledged", DEMO_RESCUE, "Acknowledgement confirmed by coordinator", iso(nowMs, 30)),
      ],
    }),
    base({
      // Unacknowledged and HIGH: the sweep escalates it 20 minutes after createdAt.
      reportId: "seed-rep-res-002",
      userId: SEED_OWNER_IDS[2],
      category: "shelter",
      urgency: "high",
      urgencyWeight: 2,
      description: `${REPORT_DEMO_TAG} Roof of a community relief hall damaged; rain is reaching the area where people are sheltering.`,
      isSOS: false,
      location: { lat: 22.565, lng: 88.38, address: "Demo address: Community hall grounds", zone: "Zone A - Central" },
      status: "received",
      assignedDashboard: "rescue",
      createdAt: ago(nowMs, 12),
      syncedAt: ago(nowMs, 11),
      updatedAt: ago(nowMs, 11),
      peopleAffected: 20,
      accessConditions: "Access road open to light trucks in this simulation.",
      activityTrail: [trailEntry("seed-act-r2-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 12))],
    }),
    base({
      reportId: "seed-rep-res-003",
      userId: SEED_OWNER_IDS[4],
      category: "missing_person",
      urgency: "high",
      urgencyWeight: 2,
      description: `${REPORT_DEMO_TAG} Child in a yellow raincoat separated from family near a station entrance during an evacuation.`,
      isSOS: false,
      location: { lat: 22.58, lng: 88.355, address: "Demo address: Station concourse, gate 2", zone: "Zone A - Central" },
      status: "dispatched",
      assignedDashboard: "rescue",
      createdAt: ago(nowMs, 50),
      syncedAt: ago(nowMs, 49),
      updatedAt: ago(nowMs, 15),
      assignedTeamOrUnit: "Demo Rescue Squad 4",
      acknowledgedAt: ago(nowMs, 30),
      acknowledgedBy: DEMO_RESCUE.name,
      peopleAffected: 1,
      activityTrail: [
        trailEntry("seed-act-r3-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 50)),
        trailEntry("seed-act-r3-2", "Incident acknowledged", DEMO_RESCUE, "Acknowledgement confirmed by coordinator", iso(nowMs, 30)),
        trailEntry("seed-act-r3-3", "Unit assigned: Demo Rescue Squad 4", DEMO_RESCUE, "Assigned to Demo Rescue Squad 4", iso(nowMs, 15)),
      ],
    }),
    base({
      reportId: "seed-rep-res-004",
      userId: SEED_OWNER_IDS[3],
      category: "other",
      urgency: "normal",
      urgencyWeight: 1,
      description: `${REPORT_DEMO_TAG} Fallen power line across an access road; no fire seen, but vehicles cannot pass.`,
      isSOS: false,
      location: { lat: 22.6, lng: 88.4, address: "Demo address: Cross Street 4", zone: "Zone C - Harbor" },
      status: "resolved",
      assignedDashboard: "rescue",
      createdAt: ago(nowMs, 130),
      syncedAt: ago(nowMs, 129),
      updatedAt: ago(nowMs, 20),
      assignedTeamOrUnit: "Demo Utility Crew",
      acknowledgedAt: ago(nowMs, 90),
      acknowledgedBy: DEMO_RESCUE.name,
      resolvedNotes: "Simulated: line isolated and cleared, road reopened.",
      peopleAffected: 1,
      activityTrail: [
        trailEntry("seed-act-r4-1", "Emergency report created", { role: "victim" }, null, iso(nowMs, 130)),
        trailEntry("seed-act-r4-2", "Incident acknowledged", DEMO_RESCUE, "Acknowledgement confirmed by coordinator", iso(nowMs, 90)),
        trailEntry("seed-act-r4-3", "Unit assigned: Demo Utility Crew", DEMO_RESCUE, "Assigned to Demo Utility Crew", iso(nowMs, 80)),
        trailEntry("seed-act-r4-4", "Incident resolved", DEMO_RESCUE, "Simulated: line isolated and cleared, road reopened.", iso(nowMs, 20)),
      ],
    }),
  ];
}

/**
 * Escalation log entries for the two escalated demo reports, in the canonical shape written by
 * the real code (`type`, `triggeredAt`, `actor`, `actorName`, `actorRole`). The automatic one
 * uses the real deterministic id `auto_<reportId>` pattern, prefixed so it stays identifiable.
 */
export function buildSeedEscalationLogs(nowMs) {
  return [
    {
      logId: "seed-esc-med-001",
      reportId: "seed-rep-med-001",
      triggeredAt: ago(nowMs, 25),
      type: "manual",
      reason: "Simulated demo escalation by a responder.",
      previousUrgency: "high",
      newUrgency: "critical",
      actor: DEMO_MEDICAL.uid,
      actorName: DEMO_MEDICAL.name,
      actorRole: DEMO_MEDICAL.role,
    },
    {
      logId: "seed-esc-res-001",
      reportId: "seed-rep-res-001",
      triggeredAt: ago(nowMs, 50),
      type: "auto",
      reason: "No acknowledgement within 10 minutes of the report (policy for critical reports).",
      previousUrgency: "critical",
      newUrgency: "critical",
      actor: SYSTEM_ESCALATION.uid,
      actorName: SYSTEM_ESCALATION.name,
      actorRole: SYSTEM_ESCALATION.role,
    },
  ];
}

// ---------------------------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------------------------

const GEO_CELL_DEGREES = 0.2;
const GEO_LAT_CELLS = Math.round(180 / GEO_CELL_DEGREES);
const GEO_LNG_CELLS = Math.round(360 / GEO_CELL_DEGREES);
const GEO_MARGIN = 1.01;
const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_DEGREE = (EARTH_RADIUS_KM * Math.PI) / 180;

/**
 * Same algorithm as `computeGeoCells` in lib/utils/alert-geo.ts (the seed script is plain Node
 * and cannot import TypeScript). tests/t8/seed-conformance proves the two agree for every seeded
 * circle. Seed circles are small and far from the poles and the antimeridian.
 */
export function computeSeedGeoCells(center, radiusKm) {
  const wrap = (i) => ((i % GEO_LNG_CELLS) + GEO_LNG_CELLS) % GEO_LNG_CELLS;
  const latIndex = (lat) =>
    Math.min(GEO_LAT_CELLS - 1, Math.max(0, Math.floor((lat + 90) / GEO_CELL_DEGREES)));
  const dLatDeg = (radiusKm / KM_PER_DEGREE) * GEO_MARGIN;
  const ratio = Math.sin(radiusKm / EARTH_RADIUS_KM) / Math.cos((center.lat * Math.PI) / 180);
  const dLngDeg = ((Math.asin(ratio) * 180) / Math.PI) * GEO_MARGIN;
  const latLo = latIndex(center.lat - dLatDeg);
  const latHi = latIndex(center.lat + dLatDeg);
  const lngLo = Math.floor((center.lng - dLngDeg + 180) / GEO_CELL_DEGREES);
  const lngHi = Math.floor((center.lng + dLngDeg + 180) / GEO_CELL_DEGREES);
  const cells = [];
  for (let la = latLo; la <= latHi; la += 1) {
    for (let ln = lngLo; ln <= lngHi; ln += 1) cells.push(`g${la}_${wrap(ln)}`);
  }
  return cells;
}

/**
 * Three demo alerts, each with its private audit record. The public document follows
 * PublicAlertDocument (lib/server/alert-plan.ts): no creator fields, a known issuer label,
 * `geoCells` computed from the circle, `active: true`. The audit record follows
 * AlertAuditDocument and names the seed script, never a person.
 */
export function buildSeedAlerts(nowMs) {
  const make = (id, minutesAgo, durationHours, rest) => {
    const circle = rest.coordinates && rest.radiusKm ? computeSeedGeoCells(rest.coordinates, rest.radiusKm) : [];
    const createdAt = ago(nowMs, minutesAgo);
    return {
      alert: {
        alertId: id,
        title: rest.title,
        message: rest.message,
        severity: rest.severity,
        area: rest.area,
        coordinates: rest.coordinates ?? null,
        radiusKm: rest.radiusKm ?? null,
        geoCells: circle,
        active: true,
        issuedBy: "Administrator",
        createdAt,
        expiresAt: new Date(nowMs + durationHours * HOUR - minutesAgo * MIN),
      },
      audit: {
        alertId: id,
        createdByUid: "seed-script",
        createdByName: "RapidAID demo seed script",
        createdByRole: "seed",
        requestId: null,
        createdAt,
      },
    };
  };

  return [
    make("seed-alert-001", 60, 24, {
      title: `${ALERT_DEMO_TAG} Flood warning, low-lying areas`,
      message: "Simulated alert: river levels are high. People in low-lying areas should move to higher ground.",
      severity: "critical",
      area: "Demo Zone B - Lowlands",
      coordinates: { lat: 22.54, lng: 88.33 },
      radiusKm: 5,
    }),
    make("seed-alert-002", 120, 48, {
      title: `${ALERT_DEMO_TAG} Boil drinking water`,
      message: "Simulated alert: boil drinking water for at least three minutes until further notice.",
      severity: "warning",
      area: "Demo Zones A and C",
      coordinates: null,
      radiusKm: null,
    }),
    make("seed-alert-003", 180, 72, {
      title: `${ALERT_DEMO_TAG} Relief shelter open`,
      message: "Simulated alert: a relief shelter is open with food, dry bedding and a first-aid point.",
      severity: "info",
      area: "Demo community sports hall",
      coordinates: { lat: 22.565, lng: 88.38 },
      radiusKm: 2,
    }),
  ];
}

/** Demo test-account definitions, used ONLY when SEED_CREATE_TEST_USERS=yes (default: off). */
export const SEED_TEST_USERS = [
  { email: "victim@rapidaid.test", displayName: "Citizen User", role: "victim" },
  { email: "medic@rapidaid.test", displayName: "Demo Medical Responder", role: "medical" },
  { email: "rescue@rapidaid.test", displayName: "Demo Rescue Responder", role: "rescue" },
  { email: "admin@rapidaid.test", displayName: "Demo Operations Lead", role: "admin" },
];
