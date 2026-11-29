/**
 * T7 - the ONLY way alert data leaves the server (GET /api/alerts): an explicit allowlist
 * projection. Fields are copied one by one and normalised; the raw document is never spread, so
 * `createdBy`, `createdByName`, `geoCells`, audit data or anything added later cannot leak.
 * Tolerates legacy (pre-T7) documents and malformed or missing optional fields.
 */
import {
  ALERT_ISSUER_FALLBACK,
  ALERT_ISSUER_LABELS,
  ALERT_LIMITS,
  ALERT_RADIUS_KM,
  ALERT_SEVERITIES,
  type AlertSeverity,
} from "@/lib/constants/alert";
import { isValidCoordinate } from "@/lib/utils/geo";
import { toMillis } from "@/lib/server/geo-time";
import type { AlertCoordinates, LegacyAlertRead, PublicAlert } from "@/lib/types/alert";

const KNOWN_ISSUER_LABELS: readonly string[] = Object.values(ALERT_ISSUER_LABELS);

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const t = value.trim();
  return t === "" ? null : t.slice(0, max);
}

function coordinatesFrom(value: unknown): AlertCoordinates | null {
  if (typeof value !== "object" || value === null) return null;
  const { lat, lng } = value as { lat?: unknown; lng?: unknown };
  return isValidCoordinate(lat, lng) ? { lat: lat as number, lng: lng as number } : null;
}

function radiusFrom(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= ALERT_RADIUS_KM.min && value <= ALERT_RADIUS_KM.max
    ? value
    : null;
}

/** Legacy documents could carry an object-shaped area ({ name | label | address | zone, lat, lng, radiusKm }). */
function legacyAreaLabel(area: Record<string, unknown>): string {
  for (const key of ["name", "label", "address", "zone"]) {
    const t = text(area[key], ALERT_LIMITS.area.max);
    if (t) return t;
  }
  return "";
}

/**
 * Projects a stored alert to its public shape, or null when it cannot be shown (no usable title,
 * message, severity or expiry). It does NOT decide whether the alert is active or expired; see
 * `isPubliclyActive`.
 */
export function toPublicAlert(id: string, data: LegacyAlertRead | undefined | null): PublicAlert | null {
  if (!data || typeof data !== "object") return null;

  const title = text(data.title, ALERT_LIMITS.title.max);
  const message = text(data.message, ALERT_LIMITS.message.max);
  const severity = (ALERT_SEVERITIES as readonly unknown[]).includes(data.severity)
    ? (data.severity as AlertSeverity)
    : null;
  const expiresMs = toMillis(data.expiresAt);
  if (!title || !message || !severity || expiresMs === null) return null;

  let area = "";
  let coordinates = coordinatesFrom(data.coordinates);
  let radiusKm = radiusFrom(data.radiusKm);
  if (typeof data.area === "string") {
    area = text(data.area, ALERT_LIMITS.area.max) ?? "";
  } else if (typeof data.area === "object" && data.area !== null && !Array.isArray(data.area)) {
    const legacy = data.area as Record<string, unknown>;
    area = legacyAreaLabel(legacy);
    coordinates = coordinates ?? coordinatesFrom(legacy);
    radiusKm = radiusKm ?? radiusFrom(legacy.radiusKm);
  }
  // A circle needs both parts; half of one is dropped rather than guessed.
  if (coordinates === null || radiusKm === null) {
    coordinates = null;
    radiusKm = null;
  }

  const createdMs = toMillis(data.createdAt);
  const issuedBy =
    typeof data.issuedBy === "string" && KNOWN_ISSUER_LABELS.includes(data.issuedBy)
      ? data.issuedBy
      : ALERT_ISSUER_FALLBACK;

  return {
    alertId: id,
    title,
    message,
    severity,
    area,
    coordinates,
    radiusKm,
    issuedBy,
    createdAt: createdMs === null ? null : new Date(createdMs).toISOString(),
    expiresAt: new Date(expiresMs).toISOString(),
  };
}

/** True for an alert that is not cancelled (`active !== false`, so legacy documents count) and not expired. */
export function isPubliclyActive(data: LegacyAlertRead | undefined | null, nowMs: number): boolean {
  if (!data || data.active === false) return false;
  const expiresMs = toMillis(data.expiresAt);
  return expiresMs !== null && expiresMs > nowMs;
}

/** Projects a list of stored documents: drops cancelled, expired and unusable ones. */
export function toPublicAlerts(
  docs: ReadonlyArray<{ id: string; data: LegacyAlertRead | undefined }>,
  nowMs: number,
): PublicAlert[] {
  const out: PublicAlert[] = [];
  for (const d of docs) {
    if (!isPubliclyActive(d.data, nowMs)) continue;
    const projected = toPublicAlert(d.id, d.data);
    if (projected) out.push(projected);
  }
  return out;
}
