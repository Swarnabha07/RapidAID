import test from "node:test";
import assert from "node:assert/strict";
import { isPubliclyActive, toPublicAlert, toPublicAlerts } from "@/lib/server/alert-public";
import { NOW, HOUR, storedDoc } from "./helpers";

const SECRET_MARKERS = ["uid-private-123", "Private Person", "victim-name", "audit"];

const PUBLIC_KEYS = [
  "alertId",
  "area",
  "coordinates",
  "createdAt",
  "expiresAt",
  "issuedBy",
  "message",
  "radiusKm",
  "severity",
  "title",
];

test("the projection returns exactly the allowlisted fields (no geoCells, active or audit data)", () => {
  const p = toPublicAlert("al_1", storedDoc());
  assert.ok(p);
  assert.deepEqual(Object.keys(p).sort(), PUBLIC_KEYS);
  assert.equal(p.alertId, "al_1");
  assert.equal(p.issuedBy, "Medical responder");
});

test("legacy documents with createdBy / createdByName never leak them", () => {
  const legacy = storedDoc({
    createdBy: "uid-private-123",
    createdByName: "Private Person",
    issuedBy: undefined,
    geoCells: undefined,
  });
  const p = toPublicAlert("old-1", legacy);
  assert.ok(p);
  const json = JSON.stringify(p);
  for (const m of SECRET_MARKERS) assert.ok(!json.includes(m), `${m} leaked`);
  assert.ok(!("createdBy" in p) && !("createdByName" in p));
  assert.equal(p.issuedBy, "Responder", "no issuer on a legacy document -> neutral label");
});

test("unknown extra fields (victim data, audit, future fields) never pass through", () => {
  const p = toPublicAlert(
    "al_1",
    storedDoc({
      victimName: "victim-name",
      reportId: "r-1",
      auditNote: "audit trail",
      createdByUid: "uid-private-123",
      internal: { a: 1 },
      __proto__: { polluted: true },
    }),
  );
  assert.ok(p);
  assert.deepEqual(Object.keys(p).sort(), PUBLIC_KEYS);
  const json = JSON.stringify(p);
  for (const m of SECRET_MARKERS) assert.ok(!json.includes(m));
});

test("issuedBy is accepted only from the known role labels (a spoofed label is replaced)", () => {
  assert.equal(toPublicAlert("a", storedDoc({ issuedBy: "Dr. Jane Doe" }))?.issuedBy, "Responder");
  assert.equal(toPublicAlert("a", storedDoc({ issuedBy: "Rescue responder" }))?.issuedBy, "Rescue responder");
  assert.equal(toPublicAlert("a", storedDoc({ issuedBy: { x: 1 } }))?.issuedBy, "Responder");
});

test("Firestore Timestamp variants all become ISO strings", () => {
  const ms = NOW + 5 * HOUR;
  const variants: unknown[] = [
    { toMillis: () => ms }, // client/Admin Timestamp
    { toDate: () => new Date(ms) },
    { seconds: Math.floor(ms / 1000), nanoseconds: 0 },
    { _seconds: Math.floor(ms / 1000), _nanoseconds: 0 }, // serialised Admin Timestamp
    new Date(ms),
    ms,
    new Date(ms).toISOString(),
  ];
  for (const v of variants) {
    const p = toPublicAlert("a", storedDoc({ expiresAt: v, createdAt: v }));
    assert.ok(p, JSON.stringify(v));
    assert.equal(p.expiresAt, new Date(ms).toISOString());
    assert.equal(p.createdAt, new Date(ms).toISOString());
  }
});

test("missing or malformed optional fields are tolerated", () => {
  const p = toPublicAlert("a", {
    title: "Title",
    message: "Message",
    severity: "info",
    expiresAt: new Date(NOW + HOUR),
    // no area, coordinates, radius, createdAt, issuedBy, active
  });
  assert.ok(p);
  assert.equal(p.area, "");
  assert.equal(p.coordinates, null);
  assert.equal(p.radiusKm, null);
  assert.equal(p.createdAt, null);

  const odd = toPublicAlert("a", storedDoc({ coordinates: { lat: "x", lng: 5 }, radiusKm: "5", createdAt: "not a date", area: 42 }));
  assert.ok(odd);
  assert.equal(odd.coordinates, null);
  assert.equal(odd.radiusKm, null);
  assert.equal(odd.createdAt, null);
  assert.equal(odd.area, "");
});

test("a half-specified circle is dropped, never guessed", () => {
  const onlyCoords = toPublicAlert("a", storedDoc({ radiusKm: undefined }));
  assert.equal(onlyCoords?.coordinates, null);
  assert.equal(onlyCoords?.radiusKm, null);
  const outOfRange = toPublicAlert("a", storedDoc({ radiusKm: 500 }));
  assert.equal(outOfRange?.radiusKm, null);
  assert.equal(outOfRange?.coordinates, null);
});

test("a legacy object-shaped area is flattened to a label (its extra fields are not copied)", () => {
  const p = toPublicAlert(
    "a",
    storedDoc({
      coordinates: undefined,
      radiusKm: undefined,
      area: { name: "North zone", lat: 10, lng: 20, radiusKm: 3, reporter: "uid-private-123" },
    }),
  );
  assert.ok(p);
  assert.equal(p.area, "North zone");
  assert.deepEqual(p.coordinates, { lat: 10, lng: 20 });
  assert.equal(p.radiusKm, 3);
  assert.ok(!JSON.stringify(p).includes("uid-private-123"));
});

test("unusable documents are not projected", () => {
  assert.equal(toPublicAlert("a", undefined), null);
  assert.equal(toPublicAlert("a", null), null);
  assert.equal(toPublicAlert("a", storedDoc({ title: "" })), null);
  assert.equal(toPublicAlert("a", storedDoc({ title: 5 })), null);
  assert.equal(toPublicAlert("a", storedDoc({ message: undefined })), null);
  assert.equal(toPublicAlert("a", storedDoc({ severity: "urgent" })), null);
  assert.equal(toPublicAlert("a", storedDoc({ expiresAt: undefined })), null);
  assert.equal(toPublicAlert("a", storedDoc({ expiresAt: "garbage" })), null);
});

test("text is length-capped on output", () => {
  const p = toPublicAlert("a", storedDoc({ title: "t".repeat(500), message: "m".repeat(5000), area: "a".repeat(500) }));
  assert.ok(p);
  assert.equal(p.title.length, 120);
  assert.equal(p.message.length, 1000);
  assert.equal(p.area.length, 120);
});

test("active filtering: cancelled and expired alerts are excluded; legacy (no flag) counts as active", () => {
  assert.equal(isPubliclyActive(storedDoc(), NOW), true);
  assert.equal(isPubliclyActive(storedDoc({ active: false }), NOW), false);
  assert.equal(isPubliclyActive(storedDoc({ active: undefined }), NOW), true);
  assert.equal(isPubliclyActive(storedDoc({ expiresAt: new Date(NOW) }), NOW), false);
  assert.equal(isPubliclyActive(storedDoc({ expiresAt: new Date(NOW - 1) }), NOW), false);
  assert.equal(isPubliclyActive(undefined, NOW), false);

  const list = toPublicAlerts(
    [
      { id: "keep", data: storedDoc() },
      { id: "cancelled", data: storedDoc({ active: false }) },
      { id: "expired", data: storedDoc({ expiresAt: new Date(NOW - HOUR) }) },
      { id: "broken", data: storedDoc({ title: undefined }) },
      { id: "legacy", data: storedDoc({ active: undefined, createdBy: "uid-private-123" }) },
    ],
    NOW,
  );
  assert.deepEqual(list.map((a) => a.alertId), ["keep", "legacy"]);
  assert.ok(!JSON.stringify(list).includes("uid-private-123"));
});
