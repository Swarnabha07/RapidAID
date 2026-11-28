/**
 * Pure helpers shared by the T6 server modules: timestamp coercion, coordinate validation and
 * Haversine distance. No Firebase import, so they run in route handlers and in plain node tests.
 */

const EARTH_RADIUS_KM = 6371.0088;

/** Epoch milliseconds from a Firestore/Admin Timestamp, Date, number or ISO string; else null. */
export function toMillis(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof value === "object") {
    const v = value as {
      toMillis?: unknown;
      toDate?: unknown;
      seconds?: unknown;
      nanoseconds?: unknown;
      _seconds?: unknown;
      _nanoseconds?: unknown;
    };
    if (typeof v.toMillis === "function") {
      const ms = (v.toMillis as () => unknown).call(value);
      return typeof ms === "number" && Number.isFinite(ms) ? ms : null;
    }
    if (typeof v.toDate === "function") {
      const d = (v.toDate as () => unknown).call(value);
      return d instanceof Date && Number.isFinite(d.getTime()) ? d.getTime() : null;
    }
    const seconds = typeof v.seconds === "number" ? v.seconds : typeof v._seconds === "number" ? v._seconds : null;
    if (seconds !== null && Number.isFinite(seconds)) {
      const nanos =
        typeof v.nanoseconds === "number" ? v.nanoseconds : typeof v._nanoseconds === "number" ? v._nanoseconds : 0;
      return seconds * 1000 + Math.floor(nanos / 1e6);
    }
  }
  return null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/** The report's coordinates when present and valid; null for missing/legacy/invalid locations. */
export function coordinatesOf(report: Record<string, unknown>): LatLng | null {
  const loc = report.location;
  if (typeof loc !== "object" || loc === null) return null;
  const { lat, lng } = loc as { lat?: unknown; lng?: unknown };
  return isValidCoordinate(lat, lng) ? { lat: lat as number, lng: lng as number } : null;
}

/** Great-circle distance in kilometres. */
export function haversineKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
