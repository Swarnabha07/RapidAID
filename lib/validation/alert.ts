/**
 * T7 - shared alert validation and request building. Browser-safe (no Firebase/Admin import):
 * the create dialog and POST /api/alerts apply exactly the same rules.
 *
 * Only the approved fields are ever read from a body. Everything else (alertId, active,
 * createdBy, issuer, timestamps, geoCells...) is ignored here and set by the server.
 */
import {
  ALERT_DURATION,
  ALERT_LIMITS,
  ALERT_RADIUS_KM,
  ALERT_SEVERITIES,
  type AlertSeverity,
} from "@/lib/constants/alert";
import { computeGeoCells } from "@/lib/utils/alert-geo";
import { isValidCoordinate, type LatLng } from "@/lib/utils/geo";
import type { CancelAlertRequest, CreateAlertRequest } from "@/lib/types/alert";

export type AlertField =
  | "severity"
  | "title"
  | "message"
  | "area"
  | "coordinates"
  | "radiusKm"
  | "durationHours"
  | "requestId"
  | "reason"
  | "body";

export type AlertFieldErrors = Partial<Record<AlertField, string>>;

export type AlertValidationFailure = {
  ok: false;
  status: 400;
  error: string;
  fieldErrors: AlertFieldErrors;
};

export interface ValidatedNewAlert {
  severity: AlertSeverity;
  title: string;
  message: string;
  /** Plain label; "" when none was given. */
  area: string;
  coordinates: LatLng | null;
  radiusKm: number | null;
  durationHours: number;
  requestId: string | null;
}

export interface ValidatedCancel {
  reason: string | null;
}

const FORBIDDEN_KEYS = ["__proto__", "constructor", "prototype"];
// C0 controls (except tab/newline, checked separately), DEL, C1 controls, line/paragraph
// separators and bidirectional override/isolate characters used to spoof text.
const CONTROL_ANY = /[\u0000-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const CONTROL_EXCEPT_NEWLINE_TAB = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u2028\u2029\u202A-\u202E\u2066-\u2069]/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const has = (o: object, key: string) => Object.prototype.hasOwnProperty.call(o, key);

function fail(fieldErrors: AlertFieldErrors): AlertValidationFailure {
  const first = Object.values(fieldErrors)[0] ?? "Invalid request.";
  return { ok: false, status: 400, error: first, fieldErrors };
}

/** A plain JSON object, free of prototype-pollution keys. */
function asPlainBody(body: unknown): { ok: true; value: Record<string, unknown> } | AlertValidationFailure {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return fail({ body: "Request body must be a JSON object." });
  }
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_KEYS.includes(key)) return fail({ body: "Request body contains a forbidden key." });
  }
  return { ok: true, value: body as Record<string, unknown> };
}

/**
 * Plain text of `min..max` characters after trimming. `multiline` allows newlines and tabs
 * (messages only). Control characters are REJECTED, not silently stripped.
 */
function plainText(
  value: unknown,
  label: string,
  limits: { min: number; max: number },
  multiline: boolean,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") return { ok: false, error: `${label} must be text.` };
  const normalised = multiline ? value.replace(/\r\n?/g, "\n") : value;
  if ((multiline ? CONTROL_EXCEPT_NEWLINE_TAB : CONTROL_ANY).test(normalised)) {
    return { ok: false, error: `${label} contains characters that are not allowed.` };
  }
  const text = normalised.trim();
  if (text.length < limits.min) {
    return {
      ok: false,
      error: limits.min <= 1 ? `${label} is required.` : `${label} must be at least ${limits.min} characters.`,
    };
  }
  if (text.length > limits.max) return { ok: false, error: `${label} must be at most ${limits.max} characters.` };
  return { ok: true, value: text };
}

/** Validates the body of POST /api/alerts. Unknown fields are ignored. */
export function validateNewAlert(body: unknown): { ok: true; value: ValidatedNewAlert } | AlertValidationFailure {
  const plain = asPlainBody(body);
  if (!plain.ok) return plain;
  const raw = plain.value;
  const errors: AlertFieldErrors = {};

  const get = (key: string): unknown => (has(raw, key) ? raw[key] : undefined);

  // severity
  const severity = get("severity");
  if (typeof severity !== "string" || !(ALERT_SEVERITIES as readonly string[]).includes(severity)) {
    errors.severity = `Severity must be one of: ${ALERT_SEVERITIES.join(", ")}.`;
  }

  // title / message
  const title = plainText(get("title"), "Title", ALERT_LIMITS.title, false);
  if (!title.ok) errors.title = title.error;
  const message = plainText(get("message"), "Message", ALERT_LIMITS.message, true);
  if (!message.ok) errors.message = message.error;

  // area: a plain label only. The legacy object-shaped area is never trusted.
  let area = "";
  const rawArea = get("area");
  if (rawArea !== undefined && rawArea !== null) {
    if (typeof rawArea !== "string") {
      errors.area = "Area must be a plain text label.";
    } else if (rawArea.trim() !== "") {
      const a = plainText(rawArea, "Area", { min: 1, max: ALERT_LIMITS.area.max }, false);
      if (a.ok) area = a.value;
      else errors.area = a.error;
    } else if (CONTROL_ANY.test(rawArea)) {
      errors.area = "Area contains characters that are not allowed.";
    }
  }

  // coordinates + radius: both or neither
  const rawCoords = get("coordinates");
  const rawRadius = get("radiusKm");
  const hasCoords = rawCoords !== undefined && rawCoords !== null;
  const hasRadius = rawRadius !== undefined && rawRadius !== null;
  let coordinates: LatLng | null = null;
  let radiusKm: number | null = null;

  if (hasCoords !== hasRadius) {
    errors[hasCoords ? "radiusKm" : "coordinates"] = hasCoords
      ? "A radius is required when coordinates are given."
      : "Coordinates are required when a radius is given.";
  } else if (hasCoords && hasRadius) {
    if (typeof rawCoords !== "object" || Array.isArray(rawCoords)) {
      errors.coordinates = "Coordinates must be an object with lat and lng.";
    } else {
      const c = rawCoords as Record<string, unknown>;
      const lat = has(c, "lat") ? c.lat : undefined;
      const lng = has(c, "lng") ? c.lng : undefined;
      if (!isValidCoordinate(lat, lng)) {
        errors.coordinates = "Coordinates must be numbers: latitude -90 to 90, longitude -180 to 180.";
      } else {
        coordinates = { lat: lat as number, lng: lng as number };
      }
    }
    if (
      typeof rawRadius !== "number" ||
      !Number.isFinite(rawRadius) ||
      rawRadius < ALERT_RADIUS_KM.min ||
      rawRadius > ALERT_RADIUS_KM.max
    ) {
      errors.radiusKm = `Radius must be a number between ${ALERT_RADIUS_KM.min} and ${ALERT_RADIUS_KM.max} km.`;
    } else {
      radiusKm = rawRadius;
    }
    if (coordinates && radiusKm !== null && !errors.coordinates && !errors.radiusKm) {
      const geo = computeGeoCells(coordinates, radiusKm);
      if (!geo.ok) errors.coordinates = geo.error;
    }
  }

  // duration (hours). Default 24 h.
  let durationHours: number = ALERT_DURATION.defaultHours;
  const rawDuration = get("durationHours");
  if (rawDuration !== undefined && rawDuration !== null) {
    if (
      typeof rawDuration !== "number" ||
      !Number.isFinite(rawDuration) ||
      rawDuration < ALERT_DURATION.minHours ||
      rawDuration > ALERT_DURATION.maxHours
    ) {
      errors.durationHours = "Duration must be between 15 minutes and 7 days.";
    } else {
      durationHours = rawDuration;
    }
  }

  // requestId (idempotency key)
  let requestId: string | null = null;
  const rawRequestId = get("requestId");
  if (rawRequestId !== undefined && rawRequestId !== null) {
    if (
      typeof rawRequestId !== "string" ||
      rawRequestId.length < ALERT_LIMITS.requestId.min ||
      rawRequestId.length > ALERT_LIMITS.requestId.max ||
      !REQUEST_ID_PATTERN.test(rawRequestId)
    ) {
      errors.requestId = "requestId must be 8-64 letters, digits, '-' or '_'.";
    } else {
      requestId = rawRequestId;
    }
  }

  if (Object.keys(errors).length > 0) return fail(errors);
  return {
    ok: true,
    value: {
      severity: severity as AlertSeverity,
      title: (title as { value: string }).value,
      message: (message as { value: string }).value,
      area,
      coordinates,
      radiusKm,
      durationHours,
      requestId,
    },
  };
}

/** Validates the body of PATCH /api/alerts/[id]. Only `action: "cancel"` exists. */
export function validateCancelAlert(body: unknown): { ok: true; value: ValidatedCancel } | AlertValidationFailure {
  const plain = asPlainBody(body);
  if (!plain.ok) return plain;
  const raw = plain.value;
  if (!has(raw, "action") || raw.action !== "cancel") {
    return fail({ body: 'Unsupported action. Only "cancel" is allowed.' });
  }
  let reason: string | null = null;
  const rawReason = has(raw, "reason") ? raw.reason : undefined;
  if (rawReason !== undefined && rawReason !== null) {
    if (typeof rawReason !== "string") return fail({ reason: "Reason must be text." });
    if (rawReason.trim() !== "") {
      const r = plainText(rawReason, "Reason", { min: 1, max: ALERT_LIMITS.cancelReason.max }, false);
      if (!r.ok) return fail({ reason: r.error });
      reason = r.value;
    } else if (CONTROL_ANY.test(rawReason)) {
      return fail({ reason: "Reason contains characters that are not allowed." });
    }
  }
  return { ok: true, value: { reason } };
}

// ---------------------------------------------------------------------------------------------
// Form -> request (client). Parses the dialog's text inputs, then runs the SAME validator.
// ---------------------------------------------------------------------------------------------

export interface AlertFormInput {
  severity: string;
  title: string;
  message: string;
  area: string;
  /** Typed text, so an empty field stays empty instead of becoming 0. */
  lat: string;
  lng: string;
  radiusKm: string;
  durationHours: number;
}

function parseNumber(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return undefined; // not provided
  if (!/^[-+]?(\d+\.?\d*|\.\d+)$/.test(t)) return null; // provided but not a plain decimal number
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function buildCreateAlertRequest(
  form: AlertFormInput,
  requestId: string,
): { ok: true; body: CreateAlertRequest } | AlertValidationFailure {
  const lat = parseNumber(form.lat);
  const lng = parseNumber(form.lng);
  const radius = parseNumber(form.radiusKm);
  const parseErrors: AlertFieldErrors = {};
  if (lat === null || lng === null) parseErrors.coordinates = "Latitude and longitude must be plain numbers.";
  if (radius === null) parseErrors.radiusKm = "Radius must be a plain number.";
  if (Object.keys(parseErrors).length > 0) return fail(parseErrors);

  const body: Record<string, unknown> = {
    severity: form.severity,
    title: form.title,
    message: form.message,
    durationHours: form.durationHours,
    requestId,
  };
  if (form.area.trim() !== "") body.area = form.area;
  // A half-filled location is sent as-is so the shared validator reports "both or neither".
  if (lat !== undefined || lng !== undefined) {
    body.coordinates = { lat: lat ?? NaN, lng: lng ?? NaN };
  }
  if (radius !== undefined) body.radiusKm = radius;

  const checked = validateNewAlert(body);
  if (!checked.ok) return checked;
  return { ok: true, body: body as unknown as CreateAlertRequest };
}

export function buildCancelAlertRequest(reason: string): CancelAlertRequest {
  const trimmed = reason.trim();
  return trimmed ? { action: "cancel", reason: trimmed } : { action: "cancel" };
}
