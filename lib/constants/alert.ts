/**
 * T7 - shared alert constants. No imports: safe for browser, server and plain node tests.
 * Every alert limit lives here so the form, the validator, the server and the tests cannot drift.
 */

export const ALERT_SEVERITIES = ["info", "warning", "critical"] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

/** Higher number = more severe. Used for sorting. */
export const ALERT_SEVERITY_RANK: Record<AlertSeverity, number> = {
  info: 0,
  warning: 1,
  critical: 2,
};

export const ALERT_LIMITS = {
  title: { min: 3, max: 120 },
  message: { min: 3, max: 1000 },
  /** 0 = the area label is optional. */
  area: { min: 0, max: 120 },
  /** Optional reason stored privately when an alert is cancelled. */
  cancelReason: { min: 0, max: 200 },
  requestId: { min: 8, max: 64 },
} as const;

const HOUR_MS = 60 * 60 * 1000;

export const ALERT_DURATION = {
  /** 15 minutes, expressed in hours. */
  minHours: 0.25,
  /** 7 days. */
  maxHours: 168,
  /** 24 hours. */
  defaultHours: 24,
} as const;

/** Durations offered by the create dialog. The server accepts any value in [min, max]. */
export const ALERT_DURATION_OPTIONS: ReadonlyArray<{ hours: number; label: string }> = [
  { hours: 1, label: "1 hour" },
  { hours: 6, label: "6 hours" },
  { hours: 24, label: "24 hours (default)" },
  { hours: 72, label: "72 hours" },
  { hours: 168, label: "7 days" },
];

export const ALERT_DURATION_MS = {
  min: ALERT_DURATION.minHours * HOUR_MS,
  max: ALERT_DURATION.maxHours * HOUR_MS,
  default: ALERT_DURATION.defaultHours * HOUR_MS,
} as const;

export const ALERT_RADIUS_KM = { min: 0.1, max: 25 } as const;

export const ALERT_GEO = {
  /** Grid cell size in degrees (about 22 km of latitude). Cell id: g{latIdx}_{lngIdx}. */
  cellDegrees: 0.2,
  /** An alert needing more cells than this (or touching a pole) is rejected. */
  maxCells: 64,
} as const;

/** Maximum request body accepted by POST/PATCH /api/alerts. */
export const ALERT_MAX_BODY_BYTES = 8 * 1024;

/** GET /api/alerts and the client listener both read at most this many alerts. */
export const ALERT_LIST_LIMIT = 50;

export const ALERT_GET_CACHE_CONTROL = "public, s-maxage=30, stale-while-revalidate=60";

/** Public issuer labels. Derived from the verified role claim; never from the request. */
export const ALERT_ISSUER_LABELS = {
  medical: "Medical responder",
  rescue: "Rescue responder",
  admin: "Administrator",
} as const;
export type AlertIssuerRole = keyof typeof ALERT_ISSUER_LABELS;
export const ALERT_ISSUER_FALLBACK = "Responder";

export const ALERT_SEVERITY_LABELS: Record<AlertSeverity, string> = {
  info: "Information",
  warning: "Warning",
  critical: "Critical",
};

/** Name of the private (server-only) audit collection. */
export const ALERT_AUDIT_COLLECTION = "alertAudit";
export const ALERT_COLLECTION = "alerts";
