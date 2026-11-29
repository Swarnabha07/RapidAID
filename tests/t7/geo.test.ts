import test from "node:test";
import assert from "node:assert/strict";
import { haversineKm, isValidCoordinate } from "@/lib/utils/geo";
import { cellIdOf, computeGeoCells, distanceToAlertKm, isWithinAlert } from "@/lib/utils/alert-geo";
import { ALERT_GEO } from "@/lib/constants/alert";
import * as serverGeo from "@/lib/server/geo-time";

const near = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} +/- ${tol}, got ${a}`);

test("haversine: known distances", () => {
  near(haversineKm({ lat: 51.5074, lng: -0.1278 }, { lat: 48.8566, lng: 2.3522 }), 343.5, 1.5, "London-Paris");
  near(haversineKm({ lat: -33.8688, lng: 151.2093 }, { lat: -36.8485, lng: 174.7633 }), 2155, 10, "Sydney-Auckland (negative lat)");
  near(haversineKm({ lat: 0, lng: 0 }, { lat: 0, lng: 1 }), 111.19, 0.05, "equator, 1 degree of longitude");
  near(haversineKm({ lat: 0, lng: 0 }, { lat: 1, lng: 0 }), 111.19, 0.05, "prime meridian, 1 degree of latitude");
  near(haversineKm({ lat: 0, lng: 179.5 }, { lat: 0, lng: -179.5 }), 111.19, 0.05, "across the antimeridian");
  near(haversineKm({ lat: 22.9, lng: 88.4 }, { lat: 22.9, lng: 88.4 }), 0, 1e-9, "same point");
  near(haversineKm({ lat: 90, lng: 0 }, { lat: -90, lng: 0 }), Math.PI * 6371.0088, 0.01, "pole to pole");
});

test("the T6 server module still exports the same helpers (moved, not changed)", () => {
  assert.equal(serverGeo.haversineKm, haversineKm);
  assert.equal(serverGeo.isValidCoordinate, isValidCoordinate);
  assert.equal(typeof serverGeo.toMillis, "function");
  assert.equal(typeof serverGeo.coordinatesOf, "function");
  assert.equal(isValidCoordinate(0, 0), true);
  assert.equal(isValidCoordinate(90.0001, 0), false);
  assert.equal(isValidCoordinate("1", 0), false);
});

test("cell ids use the g{lat}_{lng} format on a 0.2 degree grid", () => {
  assert.equal(ALERT_GEO.cellDegrees, 0.2);
  assert.match(cellIdOf({ lat: 22.9, lng: 88.4 }), /^g\d+_\d+$/);
  assert.equal(cellIdOf({ lat: 0, lng: 0 }), "g450_900");
  assert.equal(cellIdOf({ lat: -90, lng: -180 }), "g0_0");
  // the antimeridian: -180 and 180 are the same column; the pole row is clamped
  assert.equal(cellIdOf({ lat: 0, lng: 180 }), cellIdOf({ lat: 0, lng: -180 }));
  assert.equal(cellIdOf({ lat: 90, lng: 0 }), "g899_900");
  assert.throws(() => cellIdOf({ lat: 91, lng: 0 }), RangeError);
});

test("a small circle at the equator / prime meridian covers the cells around it", () => {
  const r = computeGeoCells({ lat: 0, lng: 0 }, 5);
  assert.ok(r.ok);
  if (r.ok) {
    assert.ok(r.cells.includes(cellIdOf({ lat: 0, lng: 0 })));
    assert.ok(r.cells.includes(cellIdOf({ lat: 0.04, lng: -0.04 })));
    assert.equal(new Set(r.cells).size, r.cells.length, "no duplicate cells");
    assert.ok(r.cells.length <= ALERT_GEO.maxCells);
  }
});

test("negative coordinates work", () => {
  const r = computeGeoCells({ lat: -33.8688, lng: -70.6693 }, 10);
  assert.ok(r.ok);
  if (r.ok) assert.ok(r.cells.includes(cellIdOf({ lat: -33.8688, lng: -70.6693 })));
});

test("antimeridian: the cells wrap from column 1799 to column 0", () => {
  const east = computeGeoCells({ lat: 10, lng: 179.95 }, 15);
  const west = computeGeoCells({ lat: 10, lng: -179.95 }, 15);
  assert.ok(east.ok && west.ok);
  if (east.ok && west.ok) {
    for (const cells of [east.cells, west.cells]) {
      assert.ok(cells.includes(cellIdOf({ lat: 10, lng: 179.99 })));
      assert.ok(cells.includes(cellIdOf({ lat: 10, lng: -179.99 })));
      assert.ok(cells.some((c) => c.endsWith("_1799")));
      assert.ok(cells.some((c) => c.endsWith("_0")));
    }
  }
});

test("high latitudes: the longitude span widens, so more columns are covered", () => {
  const low = computeGeoCells({ lat: 5, lng: 20 }, 25);
  const high = computeGeoCells({ lat: 70, lng: 20 }, 25);
  assert.ok(low.ok && high.ok);
  if (low.ok && high.ok) assert.ok(high.cells.length > low.cells.length);
});

test("poles and excessive-cell circles are rejected with a clear error", () => {
  for (const [lat, r] of [
    [90, 1],
    [-90, 1],
    [89.95, 10],
    [-89.99, 5],
    [89.9, 25],
  ] as const) {
    const res = computeGeoCells({ lat, lng: 10 }, r);
    assert.equal(res.ok, false, `${lat},${r}`);
    if (!res.ok) assert.ok(res.error.length > 10);
  }
  // 25 km at 85 degrees needs more than 64 cells
  assert.equal(computeGeoCells({ lat: 85, lng: 0 }, 25).ok, false);
  // Every accepted result respects the cap; sweeping latitude finds the boundary.
  let rejected = 0;
  for (let lat = -89; lat <= 89; lat += 1) {
    const res = computeGeoCells({ lat, lng: 33.3 }, 25);
    if (res.ok) assert.ok(res.cells.length <= ALERT_GEO.maxCells, `lat ${lat}`);
    else rejected += 1;
  }
  assert.ok(rejected > 0 && rejected < 20, `rejected ${rejected}`);
});

test("radius and coordinate bounds are enforced by computeGeoCells too", () => {
  assert.equal(computeGeoCells({ lat: 0, lng: 0 }, 0.05).ok, false);
  assert.equal(computeGeoCells({ lat: 0, lng: 0 }, 26).ok, false);
  assert.equal(computeGeoCells({ lat: 0, lng: 0 }, Number.NaN).ok, false);
  assert.equal(computeGeoCells({ lat: 100, lng: 0 }, 5).ok, false);
  assert.equal(computeGeoCells({ lat: 0, lng: 0 }, 0.1).ok, true);
  assert.equal(computeGeoCells({ lat: 0, lng: 0 }, 25).ok, true);
});

test("isWithinAlert uses the exact distance; region-only alerts match nobody", () => {
  const circle = { coordinates: { lat: 22.9, lng: 88.4 }, radiusKm: 5 };
  assert.equal(isWithinAlert(circle, { lat: 22.9, lng: 88.4 }), true);
  assert.equal(isWithinAlert(circle, { lat: 22.93, lng: 88.4 }), true); // about 3.3 km
  assert.equal(isWithinAlert(circle, { lat: 22.96, lng: 88.4 }), false); // about 6.7 km
  assert.equal(isWithinAlert({ coordinates: null, radiusKm: null }, { lat: 22.9, lng: 88.4 }), false);
  assert.equal(isWithinAlert(circle, { lat: 200, lng: 0 }), false);
  near(distanceToAlertKm(circle, { lat: 22.93, lng: 88.4 }) ?? -1, 3.336, 0.05);
  assert.equal(distanceToAlertKm({ coordinates: null, radiusKm: null }, { lat: 1, lng: 1 }), null);
});

// ---- randomized coverage ---------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Destination point on the sphere, `km` away from `from` along `bearing` (radians). */
function destination(from: { lat: number; lng: number }, km: number, bearing: number) {
  const R = 6371.0088;
  const d = km / R;
  const lat1 = (from.lat * Math.PI) / 180;
  const lng1 = (from.lng * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(bearing));
  const lng2 =
    lng1 +
    Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  let lng = (lng2 * 180) / Math.PI;
  lng = ((((lng + 180) % 360) + 360) % 360) - 180;
  return { lat: (lat2 * 180) / Math.PI, lng };
}

test("randomized: every sampled point inside an alert circle lies in one of its cells", () => {
  const rand = mulberry32(20261129);
  let accepted = 0;
  let checked = 0;
  for (let trial = 0; trial < 1500; trial += 1) {
    // include the antimeridian and high latitudes on purpose
    const lat = trial % 5 === 0 ? 60 + rand() * 25 : -80 + rand() * 160;
    const lng = trial % 4 === 0 ? (rand() < 0.5 ? 179 + rand() : -180 + rand()) : -180 + rand() * 360;
    const radius = 0.1 + rand() * 24.9;
    const center = { lat, lng };
    const res = computeGeoCells(center, radius);
    if (!res.ok) continue;
    accepted += 1;
    const cells = new Set(res.cells);
    assert.ok(cells.has(cellIdOf(center)), "the centre's own cell");
    for (let i = 0; i < 40; i += 1) {
      const dist = (i < 8 ? 0.9999 : rand()) * radius; // some points right at the edge
      const p = destination(center, dist, rand() * 2 * Math.PI);
      if (!isValidCoordinate(p.lat, p.lng)) continue;
      assert.ok(haversineKm(center, p) <= radius + 1e-6, "sampled point is inside the circle");
      checked += 1;
      assert.ok(cells.has(cellIdOf(p)), `point ${p.lat},${p.lng} missing for centre ${lat},${lng} r=${radius}`);
    }
  }
  assert.ok(accepted > 800, `accepted ${accepted}`);
  assert.ok(checked > 20000, `checked ${checked}`);
});
