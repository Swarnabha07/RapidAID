/**
 * Canonical report constants: the single source for the client, the server routes, the unit
 * tests and (by comment + drift test) `firestore.rules`.
 *
 * This module has NO imports so it is safe in the browser, in Next.js route handlers and in
 * plain node tests. `firestore.rules` cannot import TypeScript, so the rules repeat these
 * values; `tests/schema/constants-rules-drift.test.ts` fails if the two disagree.
 */

// ---------------------------------------------------------------------------
// Enumerations
// ---------------------------------------------------------------------------

export const REPORT_CATEGORIES = [
  "medical",
  "water",
  "shelter",
  "missing_person",
  "other",
] as const;
export type ReportCategory = (typeof REPORT_CATEGORIES)[number];

export const REPORT_URGENCIES = ["critical", "high", "normal"] as const;
export type ReportUrgency = (typeof REPORT_URGENCIES)[number];

export const REPORT_STATUSES = [
  "received",
  "in_progress",
  "dispatched",
  "resolved",
] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_DASHBOARDS = ["medical", "rescue"] as const;
export type ReportDashboard = (typeof REPORT_DASHBOARDS)[number];

/**
 * How a report's category/urgency was produced.
 *  - "manual":     a person chose them; NO AI ran. The only value a citizen write may carry.
 *  - "on-device" / "cloud": reserved for trusted processing that really ran (T3 onwards).
 */
export const REPORT_PROCESSORS = ["on-device", "cloud", "manual"] as const;
export type ReportProcessor = (typeof REPORT_PROCESSORS)[number];

/** Provenance stamped on every citizen-created report. Citizens cannot choose another one. */
export const CITIZEN_PROCESSED_BY: ReportProcessor = "manual";
/** Confidence stamped on every citizen-created report (no AI ran, so there is none). */
export const CITIZEN_CONFIDENCE_SCORE = null;

// ---------------------------------------------------------------------------
// Urgency weight and dashboard routing
// ---------------------------------------------------------------------------

export const URGENCY_WEIGHTS = { critical: 3, high: 2, normal: 1 } as const;
export type ReportUrgencyWeight = (typeof URGENCY_WEIGHTS)[ReportUrgency];

export function urgencyWeightOf(urgency: ReportUrgency): ReportUrgencyWeight {
  return URGENCY_WEIGHTS[urgency] ?? URGENCY_WEIGHTS.normal;
}

/** "medical" category goes to the medical dashboard; every other category goes to rescue. */
export function dashboardForCategory(category: ReportCategory): ReportDashboard {
  return category === "medical" ? "medical" : "rescue";
}

// ---------------------------------------------------------------------------
// Limits and patterns
// ---------------------------------------------------------------------------

export const REPORT_LIMITS = {
  description: 1000,
  translatedDescription: 1000,
  address: 300,
  zone: 100,
  reportedInjuries: 500,
  accessConditions: 500,
  note: 500,
  resolutionNote: 1000,
  unitName: 80,
  peopleAffectedMin: 1,
  peopleAffectedMax: 500,
} as const;

export const REPORT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
export const LANGUAGE_PATTERN = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

// ---------------------------------------------------------------------------
// Citizen-create document shape (must match isValidNewReport in firestore.rules)
// ---------------------------------------------------------------------------

/** Keys every citizen-created report must contain. */
export const NEW_REPORT_REQUIRED_KEYS = [
  "reportId",
  "userId",
  "category",
  "urgency",
  "urgencyWeight",
  "description",
  "translatedDescription",
  "originalLanguage",
  "isSOS",
  "location",
  "mediaUrl",
  "processedBy",
  "confidenceScore",
  "status",
  "assignedDashboard",
  "isDuplicateOf",
  "escalated",
  "escalatedAt",
  "createdAt",
  "syncedAt",
  "updatedAt",
  "assignedTeamOrUnit",
  "acknowledgedAt",
  "resolvedNotes",
  "activityTrail",
  "peopleAffected",
  "reportedInjuries",
] as const;

/** Keys a citizen-created report MAY contain; written only when the citizen provided a value. */
export const NEW_REPORT_OPTIONAL_KEYS = ["accessConditions"] as const;

/**
 * Keys the caller adds itself because the timestamp / server-timestamp types differ between the
 * client SDK and the Admin SDK. Everything else comes from buildNewReportFields().
 */
export const NEW_REPORT_CALLER_KEYS = [
  "createdAt",
  "syncedAt",
  "updatedAt",
  "activityTrail",
] as const;

// ---------------------------------------------------------------------------
// Initial activity-trail wording (client wording is canonical)
// ---------------------------------------------------------------------------

export const INITIAL_TRAIL = {
  sos: { action: "⚡ Emergency SOS Triggered", note: "Instant SOS beacon" },
  standard: { action: "Emergency report created", note: null },
} as const;

/** Appended to the note when the report was created by the server fallback route. */
export const SERVER_FALLBACK_NOTE = "Submitted via server fallback";

// ---------------------------------------------------------------------------
// Escalation policy (T6: consumed by the sweep and the Escalation Watch UI)
// ---------------------------------------------------------------------------

export const ESCALATION_POLICY = {
  /** Unacknowledged = status "received". Minutes before an unacknowledged report escalates. */
  criticalAfterMinutes: 10,
  highAfterMinutes: 20,
  /** Interval of the scheduled / on-demand sweep. */
  sweepIntervalMinutes: 5,
} as const;

/**
 * Minutes after `createdAt` at which an unacknowledged report of this urgency is escalated
 * automatically, or null when the urgency is not subject to automatic escalation (normal).
 */
export function escalationThresholdMinutes(urgency: string | null | undefined): number | null {
  if (urgency === "critical") return ESCALATION_POLICY.criticalAfterMinutes;
  if (urgency === "high") return ESCALATION_POLICY.highAfterMinutes;
  return null;
}

/** Display/derivation constants for the Escalation Watch (never used to change data). */
export const WATCH_POLICY = {
  /** A report is "approaching" its threshold from this fraction of it onwards. */
  approachingFraction: 0.8,
  /**
   * Minutes after the threshold before an unescalated report counts as overdue / potentially
   * delayed: by then at least one sweep interval has elapsed, so the sweep should have run.
   */
  overdueGraceMinutes: ESCALATION_POLICY.sweepIntervalMinutes,
} as const;

// ---------------------------------------------------------------------------
// Duplicate processing policy (T6)
// ---------------------------------------------------------------------------

export const DEDUPE_POLICY = {
  /** A primary must be at most this many minutes older than the new report. */
  windowMinutes: 30,
  /** ...and at most this far away (Haversine, kilometres). */
  radiusKm: 0.5,
  /** Same-category reports examined per new report. More than this = truncated scan = human review. */
  scanLimit: 100,
  /** Reports processed per sweep run (the rest wait for the next run). */
  batchLimit: 50,
  /** Page size when scanning for unprocessed reports. */
  pageSize: 100,
  /** Maximum pages scanned per run. */
  maxPages: 5,
  /** First run without a watermark only looks this far back (older reports stay unprocessed). */
  initialLookbackHours: 24,
  /** The watermark is re-read with this overlap to tolerate commit-time skew. */
  watermarkOverlapSeconds: 120,
  /** Suggested primaries stored on a review item. */
  maxReviewCandidates: 5,
} as const;

// ---------------------------------------------------------------------------
// Sweep (T6): lease, throttle, budget
// ---------------------------------------------------------------------------

export const SWEEP_POLICY = {
  /** A run holds the lease for this long at most (a crashed run frees it afterwards). */
  leaseSeconds: 120,
  /** Minimum time between two run STARTS, whoever triggers them. */
  throttleSeconds: 60,
  /** A run stops starting new work after this many milliseconds (remaining work waits). */
  runBudgetMs: 40_000,
  /** Escalation query page size and page cap per urgency (bounded reads). */
  escalationPageSize: 50,
  escalationMaxPages: 4,
  /** The dashboard backup trigger interval. */
  dashboardIntervalMs: ESCALATION_POLICY.sweepIntervalMinutes * 60_000,
  /** Minimum length of CRON_SECRET; a shorter or missing secret disables the route. */
  minSecretLength: 32,
} as const;

/** Identity recorded for automatic (non-human) actions. */
export const SYSTEM_ACTORS = {
  escalation: {
    uid: "system_timeout",
    name: "RapidAID escalation policy",
    role: "system",
  },
  dedupe: {
    uid: "system_dedupe",
    name: "RapidAID duplicate check",
    role: "system",
  },
} as const;

/** How an escalation happened. Documents escalated before T6 have no type ("unknown"). */
export const ESCALATION_TYPES = ["auto", "manual"] as const;
export type EscalationType = (typeof ESCALATION_TYPES)[number];

/** Why a report was sent to human duplicate review. */
export const DUPLICATE_REVIEW_REASONS = [
  "ambiguous",
  "higher_urgency",
  "truncated_scan",
  "subject_already_actioned",
] as const;
export type DuplicateReviewReason = (typeof DUPLICATE_REVIEW_REASONS)[number];

/** Responder-facing explanation for each review reason (shared by the server and the UI). */
export const DUPLICATE_REVIEW_REASON_TEXT: Record<DuplicateReviewReason, string> = {
  ambiguous: "More than one nearby report matches, so it was not linked automatically.",
  higher_urgency: "This report is more urgent than the nearby report, so it was not linked automatically.",
  truncated_scan: "Too many nearby reports to check completely, so it was not linked automatically.",
  subject_already_actioned: "A responder has already acted on this report, so it was not linked automatically.",
};

export const DUPLICATE_REVIEW_STATES = ["pending", "confirmed", "dismissed", "unlinked"] as const;
export type DuplicateReviewState = (typeof DUPLICATE_REVIEW_STATES)[number];
