/**
 * T7 - geographic targeting for alerts: a coarse 0.2-degree grid (`geoCells`) plus an exact
 * Haversine check. Pure and browser-safe (no Firebase).
 *
 * The grid is only a coarse index. A cell list over-approximates the alert circle (it covers its
 * bounding box), so a point inside the circle is ALWAYS in one of the cells; whether a point is
 * really inside is decided by `isWithinAlert` (exact distance). T7 has no push or recipient
 * selection; the cells are stored so a later feature can pre-filter without a schema change.
 */
import { ALERT_GEO, ALERT_RADIUS_KM } from "@/lib/constants/alert";
import { EARTH_RADIUS_KM, haversineKm, isValidCoordinate, type LatLng } from "@/lib/utils/geo";

const LAT_CELLS = Math.round(180 / ALERT_GEO.cellDegrees); // 900 rows
const LNG_CELLS = Math.round(360 / ALERT_GEO.cellDegrees); // 1800 columns
const KM_PER_DEGREE = (EARTH_RADIUS_KM * Math.PI) / 180;
/** Safety margin so floating-point error can never leave a point just outside the cell list. */
const MARGIN = 1.01;

export type GeoCellsResult = { ok: true; cells: string[] } | { ok: false; error: string };

function latIndex(lat: number): number {
  const idx = Math.floor((lat + 90) / ALERT_GEO.cellDegrees);
  return Math.min(LAT_CELLS - 1, Math.max(0, idx)); // lat = 90 belongs to the top row
}

/** Column index of a longitude, wrapped into [0, LNG_CELLS) so -180 and 180 share a column. */
function lngIndex(lng: number): number {
  return wrapLng(Math.floor((lng + 180) / ALERT_GEO.cellDegrees));
}

function wrapLng(idx: number): number {
  return ((idx % LNG_CELLS) + LNG_CELLS) % LNG_CELLS;
}

function cellId(latIdx: number, lngIdx: number): string {
  return `g${latIdx}_${lngIdx}`;
}

/** The grid cell that contains a point. Throws for an invalid coordinate. */
export function cellIdOf(point: LatLng): string {
  if (!isValidCoordinate(point.lat, point.lng)) throw new RangeError("Invalid coordinate");
  return cellId(latIndex(point.lat), lngIndex(point.lng));
}

/**
 * Every cell overlapping the bounding box of the circle (center, radiusKm).
 * - Longitude span grows with latitude: dLng = asin(sin(d) / cos(lat)).
 * - Longitudes wrap at the antimeridian.
 * - Rejects a circle that touches a pole, an invalid input, or one needing more than
 *   ALERT_GEO.maxCells cells, with a message that is safe to show to the person.
 */
export function computeGeoCells(center: LatLng, radiusKm: number): GeoCellsResult {
  if (!isValidCoordinate(center.lat, center.lng)) {
    return { ok: false, error: "Coordinates are not valid." };
  }
  if (
    typeof radiusKm !== "number" ||
    !Number.isFinite(radiusKm) ||
    radiusKm < ALERT_RADIUS_KM.min ||
    radiusKm > ALERT_RADIUS_KM.max
  ) {
    return {
      ok: false,
      error: `Radius must be between ${ALERT_RADIUS_KM.min} and ${ALERT_RADIUS_KM.max} km.`,
    };
  }

  const dLatDeg = (radiusKm / KM_PER_DEGREE) * MARGIN;
  const latMin = center.lat - dLatDeg;
  const latMax = center.lat + dLatDeg;
  if (latMin <= -90 || latMax >= 90) {
    return { ok: false, error: "The alert area cannot include a pole. Choose a different location or a smaller radius." };
  }

  const angular = radiusKm / EARTH_RADIUS_KM;
  const ratio = Math.sin(angular) / Math.cos((center.lat * Math.PI) / 180);
  if (!(ratio < 1)) {
    return { ok: false, error: "The alert area is too close to a pole. Choose a different location or a smaller radius." };
  }
  const dLngDeg = ((Math.asin(ratio) * 180) / Math.PI) * MARGIN;

  const latLo = latIndex(latMin);
  const latHi = latIndex(latMax);
  // Unwrapped column range (may run past 0 or LNG_CELLS across the antimeridian).
  const lngLo = Math.floor((center.lng - dLngDeg + 180) / ALERT_GEO.cellDegrees);
  const lngHi = Math.floor((center.lng + dLngDeg + 180) / ALERT_GEO.cellDegrees);

  const latCount = latHi - latLo + 1;
  const lngCount = lngHi - lngLo + 1;
  if (lngCount >= LNG_CELLS || latCount * lngCount > ALERT_GEO.maxCells) {
    return {
      ok: false,
      error: "The alert area is too large for this location. Choose a smaller radius or a lower latitude.",
    };
  }

  const cells: string[] = [];
  for (let la = latLo; la <= latHi; la += 1) {
    for (let ln = lngLo; ln <= lngHi; ln += 1) cells.push(cellId(la, wrapLng(ln)));
  }
  return { ok: true, cells };
}

export interface AlertCircle {
  coordinates: LatLng | null;
  radiusKm: number | null;
}

/**
 * Exact check: is the point inside the alert circle? Region-label-only alerts (no coordinates or
 * radius) never match a point: they are feed-only and apply to nobody geographically.
 */
export function isWithinAlert(alert: AlertCircle, point: LatLng): boolean {
  if (!alert.coordinates || alert.radiusKm === null) return false;
  if (!isValidCoordinate(point.lat, point.lng)) return false;
  return haversineKm(alert.coordinates, point) <= alert.radiusKm;
}

/** Exact distance from the alert's centre to a point, or null for a region-only alert. */
export function distanceToAlertKm(alert: AlertCircle, point: LatLng): number | null {
  if (!alert.coordinates || !isValidCoordinate(point.lat, point.lng)) return null;
  return haversineKm(alert.coordinates, point);
}
