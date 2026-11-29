import test from "node:test";
import assert from "node:assert/strict";
import {
  ALERT_EMPTY_TEXT,
  alertNotices,
  alertsReducer,
  bellLabel,
  countCritical,
  describeAlertsError,
  distanceText,
  expiryText,
  filterUnexpired,
  initialAlertsState,
  mapAlertDoc,
  sortAlerts,
  toEpochMs,
  visibleAlerts,
} from "@/lib/utils/alert-view";
import {
  alertErrorFromResponse,
  generateRequestId,
  performCancelAlert,
  performCreateAlert,
  type AlertClientDeps,
} from "@/lib/utils/alert-client";
import { ResponderActionError } from "@/lib/utils/action-errors";
import { buildCancelAlertRequest } from "@/lib/validation/alert";
import { HOUR, NOW, body, storedDoc, view } from "./helpers";
import type { CreateAlertRequest } from "@/lib/types/alert";

// ---- expiry, sorting ------------------------------------------------------------------------

test("expiry filtering uses the injected clock", () => {
  const alerts = [
    view({ alertId: "live", expiresAt: NOW + 1 }),
    view({ alertId: "edge", expiresAt: NOW }),
    view({ alertId: "gone", expiresAt: NOW - 1 }),
  ];
  assert.deepEqual(filterUnexpired(alerts, NOW).map((a) => a.alertId), ["live"]);
  // later clock: the same alert drops off while the page stays open
  assert.deepEqual(filterUnexpired(alerts, NOW + 2).map((a) => a.alertId), []);
  assert.deepEqual(filterUnexpired(alerts, NOW - 10).map((a) => a.alertId), ["live", "edge", "gone"]);
});

test("sorting: severity first, then newest first, then stable by id", () => {
  const sorted = sortAlerts([
    view({ alertId: "info-new", severity: "info", createdAt: NOW - 1 * HOUR }),
    view({ alertId: "crit-old", severity: "critical", createdAt: NOW - 5 * HOUR }),
    view({ alertId: "warn", severity: "warning", createdAt: NOW - 2 * HOUR }),
    view({ alertId: "crit-new", severity: "critical", createdAt: NOW - 1 * HOUR }),
    view({ alertId: "crit-unknown", severity: "critical", createdAt: null }),
    view({ alertId: "b-tie", severity: "info", createdAt: NOW - 1 * HOUR }),
  ]);
  assert.deepEqual(sorted.map((a) => a.alertId), ["crit-new", "crit-old", "crit-unknown", "warn", "b-tie", "info-new"]);
  const input = [view({ alertId: "x" }), view({ alertId: "a" })];
  sortAlerts(input);
  assert.equal(input[0].alertId, "x", "the input array is not mutated");
});

test("visibleAlerts removes expired alerts and sorts the rest", () => {
  const out = visibleAlerts(
    [
      view({ alertId: "i", severity: "info" }),
      view({ alertId: "c", severity: "critical" }),
      view({ alertId: "x", severity: "critical", expiresAt: NOW - 1 }),
    ],
    NOW,
  );
  assert.deepEqual(out.map((a) => a.alertId), ["c", "i"]);
  assert.equal(countCritical(out), 1);
});

test("expiry wording", () => {
  assert.equal(expiryText(NOW - 1, NOW), "Expired");
  assert.equal(expiryText(NOW + 30_000, NOW), "Expires in 1 min");
  assert.equal(expiryText(NOW + 45 * 60_000, NOW), "Expires in 45 min");
  assert.equal(expiryText(NOW + HOUR, NOW), "Expires in 1 h");
  assert.equal(expiryText(NOW + 2 * HOUR + 5 * 60_000, NOW), "Expires in 2 h 5 min");
  assert.equal(expiryText(NOW + 72 * HOUR, NOW), "Expires in 3 days");
});

// ---- notices and wording ---------------------------------------------------------------------

test("cached data is disclosed as possibly stale and never as current", () => {
  const offline = alertNotices({ loaded: true, online: false, fromCache: true, truncated: false, skipped: 0 });
  assert.equal(offline.length, 1);
  assert.match(offline[0].text, /offline/i);
  assert.match(offline[0].text, /out of date/i);
  assert.match(offline[0].text, /new alerts cannot arrive/i);

  const online = alertNotices({ loaded: true, online: true, fromCache: true, truncated: false, skipped: 0 });
  assert.match(online[0].text, /saved on this device/i);
  assert.match(online[0].text, /out of date/i);

  const fresh = alertNotices({ loaded: true, online: true, fromCache: false, truncated: false, skipped: 0 });
  assert.deepEqual(fresh, []);
  for (const n of [...offline, ...online]) assert.doesNotMatch(n.text, /\bup to date\b|\bcurrent\b|\blatest\b/i);
});

test("offline before any data: no claim about alerts, and no 'all clear'", () => {
  const n = alertNotices({ loaded: false, online: false, fromCache: false, truncated: false, skipped: 0 });
  assert.equal(n.length, 1);
  assert.match(n[0].text, /cannot be loaded/i);
});

test("truncation and skipped documents are disclosed", () => {
  const n = alertNotices({ loaded: true, online: true, fromCache: false, truncated: true, skipped: 2 });
  assert.equal(n.length, 2);
  assert.match(n[0].text, /first 50/);
  assert.match(n[1].text, /2 alerts could not be displayed/);
  assert.match(alertNotices({ loaded: true, online: true, fromCache: false, truncated: false, skipped: 1 })[0].text, /1 alert could not/);
});

test("the empty state is honest", () => {
  assert.equal(ALERT_EMPTY_TEXT, "No active alerts. This does not mean there is no danger.");
});

test("listener errors map to honest messages", () => {
  assert.match(describeAlertsError({ code: "permission-denied" }).message, /signed in/i);
  assert.match(describeAlertsError({ code: "firestore/unavailable" }).message, /could not be reached/i);
  assert.match(describeAlertsError(null).message, /does not mean there is no danger/i);
  assert.doesNotMatch(JSON.stringify(describeAlertsError({ code: "x", message: "INTERNAL SECRET" })), /INTERNAL SECRET/);
});

test("the bell label reflects real data only", () => {
  assert.equal(bellLabel({ loaded: false, count: 0, critical: 0 }), "Alerts: loading");
  assert.equal(bellLabel({ loaded: true, count: 0, critical: 0 }), "Alerts: none active");
  assert.equal(bellLabel({ loaded: true, count: 3, critical: 0 }), "Alerts: 3 active");
  assert.equal(bellLabel({ loaded: true, count: 3, critical: 1 }), "Alerts: 3 active, 1 critical");
});

test("distance text only for circles, and it states inside/outside honestly", () => {
  const circle = { coordinates: { lat: 22.9, lng: 88.4 }, radiusKm: 5 };
  assert.match(distanceText(circle, { lat: 22.93, lng: 88.4 }) ?? "", /inside this alert's area \(3\.3 km/);
  assert.match(distanceText(circle, { lat: 23.5, lng: 88.4 }) ?? "", /outside this alert's area \(\d+ km/);
  assert.match(distanceText(circle, { lat: 22.9005, lng: 88.4 }) ?? "", /\d+ m from its centre/);
  assert.equal(distanceText({ coordinates: null, radiusKm: null }, { lat: 1, lng: 1 }), null);
});

// ---- legacy / document mapping ---------------------------------------------------------------

test("mapAlertDoc maps a current document", () => {
  const m = mapAlertDoc("al_1", storedDoc());
  assert.equal(m.kind, "ok");
  if (m.kind === "ok") {
    assert.equal(m.alert.alertId, "al_1");
    assert.equal(m.alert.expiresAt, NOW + HOUR);
    assert.equal(m.alert.createdAt, NOW - HOUR);
    assert.equal(m.alert.issuedBy, "Medical responder");
    assert.ok(!("geoCells" in m.alert) && !("active" in m.alert));
  }
});

test("mapAlertDoc: legacy documents never expose createdBy / createdByName", () => {
  const m = mapAlertDoc("old", storedDoc({ createdBy: "uid-private-123", createdByName: "Private Person", issuedBy: undefined }));
  assert.equal(m.kind, "ok");
  if (m.kind === "ok") {
    assert.equal(m.alert.issuedBy, "Responder");
    const json = JSON.stringify(m.alert);
    assert.ok(!json.includes("uid-private-123") && !json.includes("Private Person"));
  }
});

test("mapAlertDoc: Timestamp variants, cancelled, invalid", () => {
  for (const ts of [{ toMillis: () => NOW + HOUR }, { seconds: (NOW + HOUR) / 1000, nanoseconds: 0 }, new Date(NOW + HOUR), NOW + HOUR]) {
    const m = mapAlertDoc("a", storedDoc({ expiresAt: ts }));
    assert.equal(m.kind === "ok" && m.alert.expiresAt, NOW + HOUR);
  }
  assert.equal(toEpochMs("garbage"), null);
  assert.equal(toEpochMs({}), null);
  assert.deepEqual(mapAlertDoc("a", storedDoc({ active: false })), { kind: "cancelled" });
  assert.equal(mapAlertDoc("a", storedDoc({ active: undefined })).kind, "ok", "legacy: no flag means active");
  for (const bad of [undefined, null, storedDoc({ title: "" }), storedDoc({ severity: "x" }), storedDoc({ expiresAt: undefined })]) {
    assert.deepEqual(mapAlertDoc("a", bad), { kind: "invalid" });
  }
  const object = mapAlertDoc("a", storedDoc({ coordinates: undefined, radiusKm: undefined, area: { label: "Old zone", lat: 1, lng: 2, radiusKm: 4 } }));
  assert.equal(object.kind === "ok" && object.alert.area, "Old zone");
});

// ---- reducer ---------------------------------------------------------------------------------

test("reducer: loading -> ready -> error; an error never leaves stale alerts or an empty 'all clear'", () => {
  let s = initialAlertsState();
  assert.equal(s.status, "loading");
  s = alertsReducer(s, { type: "snapshot", alerts: [view()], meta: { fromCache: true, truncated: false, skipped: 0 } });
  assert.equal(s.status, "ready");
  assert.equal(s.fromCache, true);
  assert.equal(s.alerts.length, 1);
  s = alertsReducer(s, { type: "error", error: { code: "unavailable" } });
  assert.equal(s.status, "error");
  assert.deepEqual(s.alerts, []);
  assert.ok(s.error);
  s = alertsReducer(s, { type: "reset" });
  assert.equal(s.status, "loading");
});

// ---- API wrapper -----------------------------------------------------------------------------

function deps(responses: Array<Response | Error>, tokens: Array<string | null> = ["t1", "t2"]) {
  const calls: Array<{ url: string; init: RequestInit; forceRefresh: boolean }> = [];
  const forceFlags: boolean[] = [];
  let i = 0;
  let t = 0;
  const d: AlertClientDeps = {
    getToken: async (force) => {
      forceFlags.push(force);
      return tokens[Math.min(t++, tokens.length - 1)];
    },
    fetchImpl: async (url, init) => {
      calls.push({ url, init, forceRefresh: forceFlags[forceFlags.length - 1] });
      const r = responses[Math.min(i++, responses.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return { d, calls, forceFlags };
}
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const REQUEST = body() as unknown as CreateAlertRequest;

test("publish: POSTs JSON with the bearer token and returns the alert id", async () => {
  const { d, calls } = deps([json(201, { success: true, alertId: "al_9", duplicate: false })]);
  const out = await performCreateAlert(REQUEST, d);
  assert.deepEqual(out, { alertId: "al_9", duplicate: false });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/alerts");
  assert.equal(calls[0].init.method, "POST");
  assert.equal((calls[0].init.headers as Record<string, string>).Authorization, "Bearer t1");
  assert.deepEqual(JSON.parse(calls[0].init.body as string), REQUEST);
});

test("publish: a duplicate response is reported as such", async () => {
  const { d } = deps([json(200, { success: true, alertId: "al_9", duplicate: true })]);
  assert.deepEqual(await performCreateAlert(REQUEST, d), { alertId: "al_9", duplicate: true });
});

test("a 401 refreshes the token once and retries; success after the retry", async () => {
  const { d, calls, forceFlags } = deps([json(401, { error: "expired" }), json(201, { success: true, alertId: "al_9" })]);
  await performCreateAlert(REQUEST, d);
  assert.equal(calls.length, 2);
  assert.deepEqual(forceFlags, [false, true]);
  assert.equal((calls[1].init.headers as Record<string, string>).Authorization, "Bearer t2");
  assert.equal(calls[0].init.body, calls[1].init.body, "the retry carries the same requestId");
});

test("a second 401 surfaces an auth error; the token is refreshed only once", async () => {
  const { d, calls } = deps([json(401, {})]);
  await assert.rejects(performCreateAlert(REQUEST, d), (e: unknown) => e instanceof ResponderActionError && e.kind === "auth");
  assert.equal(calls.length, 2);
});

test("not signed in: no request is sent", async () => {
  const { d, calls } = deps([json(201, {})], [null]);
  await assert.rejects(performCreateAlert(REQUEST, d), (e: unknown) => e instanceof ResponderActionError && e.kind === "auth");
  assert.equal(calls.length, 0);
});

test("error mapping for publish and cancel", async () => {
  const cases: Array<[number, unknown, string, RegExp]> = [
    [403, { error: "Forbidden: Responder privileges required" }, "forbidden", /Not allowed: Responder privileges required/],
    [404, { error: "x" }, "not-found", /no longer exists or has already expired/],
    [400, { error: "Title must be at least 3 characters." }, "invalid", /Title must be at least 3 characters/],
    [413, { error: "Request body too large." }, "invalid", /too large/],
    [500, { error: "Failed to publish the alert." }, "server", /could not confirm that the alert was published/],
    [502, "not json", "server", /Check the alert list/],
  ];
  for (const [status, payload, kind, text] of cases) {
    const { d } = deps([typeof payload === "string" ? new Response(payload, { status }) : json(status, payload)]);
    await assert.rejects(
      performCreateAlert(REQUEST, d),
      (e: unknown) => e instanceof ResponderActionError && e.kind === kind && text.test(e.message),
      `${status}`,
    );
  }
  assert.match(alertErrorFromResponse(500, "", "cancel").message, /was cancelled/);
});

test("a network failure is mapped, never thrown raw", async () => {
  const { d } = deps([new TypeError("Failed to fetch")]);
  await assert.rejects(performCreateAlert(REQUEST, d), (e: unknown) => e instanceof ResponderActionError && e.kind === "network");
});

test("an unexpected 5xx body never leaks into the message", async () => {
  const { d } = deps([json(500, { error: "stack trace: secret path /srv/app" })]);
  await assert.rejects(performCreateAlert(REQUEST, d), (e: unknown) => e instanceof Error && !/secret path/.test(e.message));
});

test("cancel: PATCHes the encoded id with the action and reports an already-cancelled alert", async () => {
  const { d, calls } = deps([json(200, { success: true, alertId: "al_9", alreadyCancelled: true })]);
  const out = await performCancelAlert("al_9/../x", buildCancelAlertRequest("  by mistake "), d);
  assert.deepEqual(out, { alreadyCancelled: true });
  assert.equal(calls[0].url, "/api/alerts/al_9%2F..%2Fx");
  assert.equal(calls[0].init.method, "PATCH");
  assert.deepEqual(JSON.parse(calls[0].init.body as string), { action: "cancel", reason: "by mistake" });
  assert.deepEqual(buildCancelAlertRequest("   "), { action: "cancel" });
});

test("request ids match the server's shape", () => {
  for (let i = 0; i < 20; i += 1) assert.match(generateRequestId(), /^[A-Za-z0-9_-]{8,64}$/);
  assert.notEqual(generateRequestId(), generateRequestId());
});
