/**
 * T7 - pure view helpers for the alert feed: mapping a stored document (including legacy ones)
 * to what the UI shows, expiry filtering with an injected clock, severity-then-recency sorting,
 * honest notices and distance text. No React, no Firebase: unit-tested in plain node.
 */
import {
  ALERT_ISSUER_FALLBACK,
  ALERT_ISSUER_LABELS,
  ALERT_LIMITS,
  ALERT_RADIUS_KM,
  ALERT_SEVERITIES,
  ALERT_SEVERITY_LABELS,
  ALERT_SEVERITY_RANK,
  type AlertSeverity,
} from "@/lib/constants/alert";
import { distanceToAlertKm, isWithinAlert } from "@/lib/utils/alert-geo";
import { isValidCoordinate, type LatLng } from "@/lib/utils/geo";
import type { AlertCoordinates, AlertView, LegacyAlertRead } from "@/lib/types/alert";

// ---------------------------------------------------------------------------------------------
// Document -> AlertView (legacy tolerant)
// ---------------------------------------------------------------------------------------------

/** Epoch ms from a Firestore Timestamp, Date, number, ISO string or {seconds}; else null. */
export function toEpochMs(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (typeof v.toMillis === "function") {
      const ms = (v.toMillis as () => unknown).call(value);
      return typeof ms === "number" && Number.isFinite(ms) ? ms : null;
    }
    const seconds = typeof v.seconds === "number" ? v.seconds : typeof v._seconds === "number" ? v._seconds : null;
    if (seconds !== null && Number.isFinite(seconds)) {
      const nanos = typeof v.nanoseconds === "number" ? v.nanoseconds : typeof v._nanoseconds === "number" ? v._nanoseconds : 0;
      return seconds * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return null;
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t === "" ? null : t.slice(0, max);
}

function coords(value: unknown): AlertCoordinates | null {
  if (typeof value !== "object" || value === null) return null;
  const { lat, lng } = value as { lat?: unknown; lng?: unknown };
  return isValidCoordinate(lat, lng) ? { lat: lat as number, lng: lng as number } : null;
}

function radius(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= ALERT_RADIUS_KM.min && value <= ALERT_RADIUS_KM.max
    ? value
    : null;
}

const KNOWN_ISSUERS: readonly string[] = Object.values(ALERT_ISSUER_LABELS);

export type MappedAlert =
  | { kind: "ok"; alert: AlertView }
  | { kind: "cancelled" }
  | { kind: "invalid" };

/**
 * Maps a stored alert to the display shape. Only public fields are read; `createdBy`,
 * `createdByName` and anything else in a legacy document are never copied. A cancelled alert
 * (`active === false`) is reported as such; an unusable document is `invalid` (counted, never shown).
 */
export function mapAlertDoc(id: string, data: LegacyAlertRead | undefined | null): MappedAlert {
  if (!data || typeof data !== "object") return { kind: "invalid" };
  if (data.active === false) return { kind: "cancelled" };

  const title = text(data.title, ALERT_LIMITS.title.max);
  const message = text(data.message, ALERT_LIMITS.message.max);
  const severity = (ALERT_SEVERITIES as readonly unknown[]).includes(data.severity)
    ? (data.severity as AlertSeverity)
    : null;
  const expiresAt = toEpochMs(data.expiresAt);
  if (!title || !message || !severity || expiresAt === null) return { kind: "invalid" };

  let area = "";
  let coordinates = coords(data.coordinates);
  let radiusKm = radius(data.radiusKm);
  if (typeof data.area === "string") {
    area = text(data.area, ALERT_LIMITS.area.max) ?? "";
  } else if (typeof data.area === "object" && data.area !== null && !Array.isArray(data.area)) {
    // Legacy object-shaped area.
    const legacy = data.area as Record<string, unknown>;
    for (const key of ["name", "label", "address", "zone"]) {
      const t = text(legacy[key], ALERT_LIMITS.area.max);
      if (t) {
        area = t;
        break;
      }
    }
    coordinates = coordinates ?? coords(legacy);
    radiusKm = radiusKm ?? radius(legacy.radiusKm);
  }
  if (coordinates === null || radiusKm === null) {
    coordinates = null;
    radiusKm = null;
  }

  return {
    kind: "ok",
    alert: {
      alertId: id,
      title,
      message,
      severity,
      area,
      coordinates,
      radiusKm,
      issuedBy:
        typeof data.issuedBy === "string" && KNOWN_ISSUERS.includes(data.issuedBy)
          ? data.issuedBy
          : ALERT_ISSUER_FALLBACK,
      createdAt: toEpochMs(data.createdAt),
      expiresAt,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Expiry, sorting, counts
// ---------------------------------------------------------------------------------------------

/** Alerts that have not expired at `nowMs` (the clock is injected). */
export function filterUnexpired(alerts: readonly AlertView[], nowMs: number): AlertView[] {
  return alerts.filter((a) => a.expiresAt > nowMs);
}

/** Most severe first, then newest first (unknown creation time last), then ID for stability. */
export function sortAlerts(alerts: readonly AlertView[]): AlertView[] {
  return [...alerts].sort((a, b) => {
    const bySeverity = ALERT_SEVERITY_RANK[b.severity] - ALERT_SEVERITY_RANK[a.severity];
    if (bySeverity !== 0) return bySeverity;
    const ac = a.createdAt ?? -Infinity;
    const bc = b.createdAt ?? -Infinity;
    if (bc !== ac) return bc > ac ? 1 : -1;
    return a.alertId < b.alertId ? -1 : a.alertId > b.alertId ? 1 : 0;
  });
}

/** What the feed shows at `nowMs`: unexpired alerts, sorted. */
export function visibleAlerts(alerts: readonly AlertView[], nowMs: number): AlertView[] {
  return sortAlerts(filterUnexpired(alerts, nowMs));
}

export function severityLabel(severity: AlertSeverity): string {
  return ALERT_SEVERITY_LABELS[severity];
}

export function countCritical(alerts: readonly AlertView[]): number {
  return alerts.filter((a) => a.severity === "critical").length;
}

/** Accessible name for the citizen bell. Counts come from real alert data only. */
export function bellLabel(input: { loaded: boolean; count: number; critical: number }): string {
  if (!input.loaded) return "Alerts: loading";
  if (input.count === 0) return "Alerts: none active";
  const base = `Alerts: ${input.count} active`;
  return input.critical > 0 ? `${base}, ${input.critical} critical` : base;
}

// ---------------------------------------------------------------------------------------------
// Honest wording
// ---------------------------------------------------------------------------------------------

export const ALERT_EMPTY_TEXT = "No active alerts. This does not mean there is no danger.";
export const ALERT_EMPTY_HINT =
  "Alerts appear here only after a responder publishes them, and only while this device can load them. If you are in danger, report it or call your local emergency number.";

export interface AlertNotice {
  tone: "info" | "warning";
  text: string;
}

/**
 * Notices shown above the feed. Cached data is never presented as current; an offline device
 * cannot receive new alerts, only show what it saved while it was online.
 */
export function alertNotices(input: {
  loaded: boolean;
  online: boolean;
  fromCache: boolean;
  truncated: boolean;
  skipped: number;
}): AlertNotice[] {
  const notices: AlertNotice[] = [];
  if (input.loaded && input.fromCache) {
    notices.push({
      tone: "warning",
      text: input.online
        ? "Showing alerts saved on this device while the connection is checked. This may be out of date: new or cancelled alerts may not appear yet."
        : "You are offline. Showing only alerts this device saved earlier. This may be out of date, and new alerts cannot arrive until you are back online.",
    });
  } else if (!input.loaded && !input.online) {
    notices.push({
      tone: "warning",
      text: "You are offline. Alerts cannot be loaded until you are back online, unless this device saved some earlier.",
    });
  }
  if (input.truncated) {
    notices.push({
      tone: "info",
      text: "Only the first 50 alerts (by expiry time) are loaded. Others may exist.",
    });
  }
  if (input.skipped > 0) {
    notices.push({
      tone: "info",
      text: `${input.skipped} alert${input.skipped === 1 ? "" : "s"} could not be displayed because ${input.skipped === 1 ? "its" : "their"} data was unreadable.`,
    });
  }
  return notices;
}

export interface AlertsErrorInfo {
  title: string;
  message: string;
}

export function describeAlertsError(error: { code?: string; message?: string } | null | undefined): AlertsErrorInfo {
  const code = (error?.code ?? "").replace(/^firestore\//, "");
  if (code === "permission-denied" || code === "unauthenticated") {
    return {
      title: "Alerts could not be loaded",
      message: "You need to be signed in to read alerts. Sign in again and retry.",
    };
  }
  if (code === "unavailable") {
    return {
      title: "Alerts could not be loaded",
      message: "The alert service could not be reached. Check your connection and try again. Alerts saved on this device, if any, are not shown here.",
    };
  }
  return {
    title: "Alerts could not be loaded",
    message: "Something went wrong while loading alerts. Try again. The absence of alerts here does not mean there is no danger.",
  };
}

// ---------------------------------------------------------------------------------------------
// Expiry / distance text
// ---------------------------------------------------------------------------------------------

export function expiryText(expiresAt: number, nowMs: number): string {
  const ms = expiresAt - nowMs;
  if (ms <= 0) return "Expired";
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `Expires in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) {
    const rest = minutes % 60;
    return rest === 0 ? `Expires in ${hours} h` : `Expires in ${hours} h ${rest} min`;
  }
  return `Expires in ${Math.floor(hours / 24)} days`;
}

function kmText(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round(km * 100) * 10)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/**
 * Distance wording for a user who EXPLICITLY chose to show it. Null for region-label-only alerts
 * (there is no centre to measure from). Never hides or filters an alert.
 */
export function distanceText(
  alert: Pick<AlertView, "coordinates" | "radiusKm">,
  point: LatLng,
): string | null {
  const km = distanceToAlertKm(alert, point);
  if (km === null) return null;
  const inside = isWithinAlert(alert, point);
  return inside
    ? `Your chosen location is inside this alert's area (${kmText(km)} from its centre).`
    : `Your chosen location is outside this alert's area (${kmText(km)} from its centre).`;
}

// ---------------------------------------------------------------------------------------------
// Listener state (reducer, so the hook stays thin and the logic is testable)
// ---------------------------------------------------------------------------------------------

export interface AlertsMeta {
  fromCache: boolean;
  truncated: boolean;
  skipped: number;
}

export interface AlertsState {
  status: "loading" | "ready" | "error";
  alerts: AlertView[];
  fromCache: boolean;
  truncated: boolean;
  skipped: number;
  error: AlertsErrorInfo | null;
}

export type AlertsAction =
  | { type: "snapshot"; alerts: AlertView[]; meta: AlertsMeta }
  | { type: "error"; error: { code?: string; message?: string } }
  | { type: "reset" };

export function initialAlertsState(): AlertsState {
  return { status: "loading", alerts: [], fromCache: false, truncated: false, skipped: 0, error: null };
}

export function alertsReducer(state: AlertsState, action: AlertsAction): AlertsState {
  switch (action.type) {
    case "snapshot":
      return {
        status: "ready",
        alerts: action.alerts,
        fromCache: action.meta.fromCache,
        truncated: action.meta.truncated,
        skipped: action.meta.skipped,
        error: null,
      };
    case "error":
      // Keep nothing from before: after a listener failure the list is unknown, not "empty".
      return { ...initialAlertsState(), status: "error", error: describeAlertsError(action.error) };
    case "reset":
      return initialAlertsState();
    default:
      return state;
  }
}
