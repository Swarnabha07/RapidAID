import test from "node:test";
import assert from "node:assert/strict";
import { validateCancelAlert, validateNewAlert, buildCreateAlertRequest } from "@/lib/validation/alert";
import { ALERT_DURATION, ALERT_LIMITS, ALERT_RADIUS_KM } from "@/lib/constants/alert";
import { body } from "./helpers";

const ok = (b: unknown) => {
  const r = validateNewAlert(b);
  assert.ok(r.ok, r.ok ? "" : r.error);
  return r.value;
};
const bad = (b: unknown, field?: string) => {
  const r = validateNewAlert(b);
  assert.equal(r.ok, false);
  if (!r.ok && field) assert.ok(field in r.fieldErrors, `expected an error on ${field}, got ${JSON.stringify(r.fieldErrors)}`);
  return r;
};

test("a complete valid body passes and is normalised", () => {
  const v = ok(body({ title: "  Flood warning  " }));
  assert.equal(v.title, "Flood warning");
  assert.equal(v.severity, "warning");
  assert.deepEqual(v.coordinates, { lat: 22.9, lng: 88.4 });
  assert.equal(v.radiusKm, 5);
  assert.equal(v.requestId, "req-12345678");
});

test("severity is required and must be one of the three values", () => {
  bad(body({ severity: undefined }), "severity");
  bad(body({ severity: "urgent" }), "severity");
  bad(body({ severity: "CRITICAL" }), "severity");
  bad(body({ severity: 1 }), "severity");
  for (const s of ["info", "warning", "critical"]) ok(body({ severity: s }));
});

test("title and message length limits (3-120 / 3-1000)", () => {
  bad(body({ title: "ab" }), "title");
  ok(body({ title: "abc" }));
  ok(body({ title: "a".repeat(ALERT_LIMITS.title.max) }));
  bad(body({ title: "a".repeat(ALERT_LIMITS.title.max + 1) }), "title");
  bad(body({ title: "   " }), "title");
  bad(body({ message: "ab" }), "message");
  ok(body({ message: "abc" }));
  ok(body({ message: "m".repeat(ALERT_LIMITS.message.max) }));
  bad(body({ message: "m".repeat(ALERT_LIMITS.message.max + 1) }), "message");
});

test("area is an optional plain label of at most 120 characters", () => {
  assert.equal(ok(body({ area: undefined })).area, "");
  assert.equal(ok(body({ area: null })).area, "");
  assert.equal(ok(body({ area: "   " })).area, "");
  ok(body({ area: "a".repeat(ALERT_LIMITS.area.max) }));
  bad(body({ area: "a".repeat(ALERT_LIMITS.area.max + 1) }), "area");
});

test("the legacy object-shaped area is not trusted", () => {
  bad(body({ area: { name: "Zone", lat: 1, lng: 2, radiusKm: 3 } }), "area");
  bad(body({ area: ["x"] }), "area");
  bad(body({ area: 5 }), "area");
});

test("non-string text and other invalid types are rejected", () => {
  for (const v of [5, true, null, undefined, {}, [], ["a"]]) {
    bad(body({ title: v }), "title");
    bad(body({ message: v }), "message");
  }
  bad(body({ durationHours: "6" }), "durationHours");
  bad(body({ radiusKm: "5" }), "radiusKm");
  bad(body({ coordinates: "22,88" }), "coordinates");
  bad(body({ coordinates: [22, 88] }), "coordinates");
  bad(body({ requestId: 12345678 }), "requestId");
});

test("control characters are rejected (not silently stripped)", () => {
  bad(body({ title: "Flood\u0000warning" }), "title");
  bad(body({ title: "Flood\nwarning" }), "title"); // no newline in a title
  bad(body({ title: "Flood\u001Bwarning" }), "title");
  bad(body({ title: "Flood\u007Fwarning" }), "title");
  bad(body({ title: "Flood\u0085warning" }), "title");
  bad(body({ area: "Zone\u0007" }), "area");
  bad(body({ message: "Move now\u0000" }), "message");
  bad(body({ message: "Move\u200Enow\u202Eevil" }), "message"); // bidi override
  // A multi-line message is fine: newline and tab are allowed in the message only.
  assert.equal(ok(body({ message: "Line one\nLine two\tTabbed" })).message, "Line one\nLine two\tTabbed");
  assert.equal(ok(body({ message: "Line one\r\nLine two" })).message, "Line one\nLine two");
});

test("coordinates must be valid", () => {
  for (const c of [
    { lat: 91, lng: 0 },
    { lat: -91, lng: 0 },
    { lat: 0, lng: 181 },
    { lat: 0, lng: -181 },
    { lat: "1", lng: 2 },
    { lat: null, lng: 2 },
    { lat: 1 },
    {},
    { lat: Number.NaN, lng: 0 },
  ]) {
    bad(body({ coordinates: c }), "coordinates");
  }
});

test("coordinates and radius must be provided together", () => {
  bad(body({ radiusKm: undefined }), "radiusKm");
  bad(body({ radiusKm: null }), "radiusKm");
  bad(body({ coordinates: undefined }), "coordinates");
  bad(body({ coordinates: null }), "coordinates");
  const none = ok(body({ coordinates: undefined, radiusKm: undefined }));
  assert.equal(none.coordinates, null);
  assert.equal(none.radiusKm, null);
  ok(body({ coordinates: null, radiusKm: null })); // region-label-only (feed-only)
});

test("radius is 0.1 to 25 km", () => {
  bad(body({ radiusKm: 0.09 }), "radiusKm");
  ok(body({ radiusKm: ALERT_RADIUS_KM.min }));
  ok(body({ radiusKm: ALERT_RADIUS_KM.max }));
  bad(body({ radiusKm: 25.01 }), "radiusKm");
  bad(body({ radiusKm: 0 }), "radiusKm");
  bad(body({ radiusKm: -5 }), "radiusKm");
  bad(body({ radiusKm: Number.POSITIVE_INFINITY }), "radiusKm");
});

test("a circle that touches a pole or needs more than 64 cells is rejected with a clear error", () => {
  const pole = bad(body({ coordinates: { lat: 90, lng: 0 }, radiusKm: 5 }), "coordinates");
  assert.match(pole.error, /pole|too large|too close/i);
  bad(body({ coordinates: { lat: 85, lng: 10 }, radiusKm: 25 }), "coordinates");
  ok(body({ coordinates: { lat: 0, lng: 0 }, radiusKm: 25 }));
});

test("duration is 15 minutes to 7 days and defaults to 24 hours", () => {
  assert.equal(ok(body({ durationHours: undefined })).durationHours, ALERT_DURATION.defaultHours);
  assert.equal(ok(body({ durationHours: null })).durationHours, 24);
  assert.equal(ok(body({ durationHours: 0.25 })).durationHours, 0.25);
  assert.equal(ok(body({ durationHours: 168 })).durationHours, 168);
  bad(body({ durationHours: 0.24 }), "durationHours");
  bad(body({ durationHours: 168.01 }), "durationHours");
  bad(body({ durationHours: 0 }), "durationHours");
  bad(body({ durationHours: -1 }), "durationHours");
  bad(body({ durationHours: Number.NaN }), "durationHours");
});

test("requestId is optional but strictly shaped", () => {
  assert.equal(ok(body({ requestId: undefined })).requestId, null);
  bad(body({ requestId: "short" }), "requestId");
  bad(body({ requestId: "has space in it" }), "requestId");
  bad(body({ requestId: "a/b/c/d/e/f/g/h" }), "requestId");
  bad(body({ requestId: "x".repeat(65) }), "requestId");
  ok(body({ requestId: "x".repeat(64) }));
});

test("malformed bodies and prototype keys are rejected", () => {
  for (const b of [null, undefined, "text", 5, true, [], [body()]]) bad(b, "body");
  bad(JSON.parse('{"__proto__": {"admin": true}, "severity":"info","title":"abc","message":"abc"}'), "body");
  bad(JSON.parse('{"constructor": {"x": 1}, "severity":"info","title":"abc","message":"abc"}'), "body");
  bad(JSON.parse('{"prototype": 1, "severity":"info","title":"abc","message":"abc"}'), "body");
});

test("inherited properties are never read", () => {
  const proto = { severity: "info", title: "abc", message: "abc" };
  const inheriting = Object.create(proto) as Record<string, unknown>;
  bad(inheriting, "severity");
});

test("unapproved extra fields are ignored and cannot appear in the validated value", () => {
  const v = ok(
    body({
      alertId: "attacker-chosen",
      active: false,
      createdBy: "someone-else",
      createdByName: "Spoofed",
      issuedBy: "Administrator",
      geoCells: ["g0_0"],
      createdAt: "1999-01-01",
      expiresAt: "2999-01-01",
      expiresInHours: 99999,
      isAdmin: true,
    }),
  );
  assert.deepEqual(Object.keys(v).sort(), [
    "area",
    "coordinates",
    "durationHours",
    "message",
    "radiusKm",
    "requestId",
    "severity",
    "title",
  ]);
});

test("cancel: only action 'cancel' with an optional plain reason", () => {
  assert.deepEqual(validateCancelAlert({ action: "cancel" }), { ok: true, value: { reason: null } });
  assert.deepEqual(validateCancelAlert({ action: "cancel", reason: "  Issued in error " }), {
    ok: true,
    value: { reason: "Issued in error" },
  });
  for (const b of [{}, { action: "edit" }, { action: "CANCEL" }, { action: "cancel", reason: 5 }, null, [], "cancel"]) {
    assert.equal(validateCancelAlert(b).ok, false);
  }
  assert.equal(validateCancelAlert({ action: "cancel", reason: "x".repeat(ALERT_LIMITS.cancelReason.max + 1) }).ok, false);
  assert.equal(validateCancelAlert({ action: "cancel", reason: "bad\u0000" }).ok, false);
  assert.equal(validateCancelAlert(JSON.parse('{"action":"cancel","__proto__":{}}')).ok, false);
  // extra fields (for example an attempt to edit) are ignored, never applied
  const r = validateCancelAlert({ action: "cancel", title: "new title", active: true });
  assert.deepEqual(r, { ok: true, value: { reason: null } });
});

test("the dialog's request builder applies the same rules and sends numbers, not text", () => {
  const form = {
    severity: "critical",
    title: "Gas leak",
    message: "Evacuate the block.",
    area: "Block 4",
    lat: "22.9",
    lng: "88.4",
    radiusKm: "2.5",
    durationHours: 6,
  };
  const built = buildCreateAlertRequest(form, "req-12345678");
  assert.ok(built.ok);
  if (built.ok) {
    assert.equal(built.body.radiusKm, 2.5);
    assert.deepEqual(built.body.coordinates, { lat: 22.9, lng: 88.4 });
    assert.equal(built.body.requestId, "req-12345678");
  }
  // empty location fields -> feed-only alert
  const feedOnly = buildCreateAlertRequest({ ...form, lat: "", lng: "", radiusKm: "" }, "req-12345678");
  assert.ok(feedOnly.ok);
  if (feedOnly.ok) {
    assert.equal("coordinates" in feedOnly.body, false);
    assert.equal("radiusKm" in feedOnly.body, false);
  }
  // half-filled, non-numeric and out-of-range inputs fail with a field error
  for (const patch of [
    { radiusKm: "" },
    { lat: "" },
    { lat: "abc" },
    { lat: "1e3" },
    { radiusKm: "26" },
    { lat: "91" },
    { title: "x" },
  ]) {
    assert.equal(buildCreateAlertRequest({ ...form, ...patch }, "req-12345678").ok, false, JSON.stringify(patch));
  }
});
