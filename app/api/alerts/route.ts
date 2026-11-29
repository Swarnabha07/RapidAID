import { NextRequest, NextResponse } from "next/server";
import {
  ALERT_GET_CACHE_CONTROL,
  ALERT_MAX_BODY_BYTES,
} from "@/lib/constants/alert";
import { jsonError, resolveActorName, verifyResponderAuth } from "@/lib/firebase/server-auth";
import { planCreateAlert } from "@/lib/server/alert-plan";
import { createAlertDocuments, listPublicAlerts } from "@/lib/server/alert-store-admin";
import { validateNewAlert } from "@/lib/validation/alert";

/**
 * POST /api/alerts
 * Publishes a public alert to the alert feed. Any responder (medical, rescue, admin) may publish
 * an alert of any severity. Nothing is pushed or sent to devices: the alert is a document that
 * signed-in clients read.
 *
 * Only { severity, title, message, area, coordinates, radiusKm, durationHours, requestId } are
 * read from the body; every other field is ignored. The ID, `active`, issuer label, timestamps
 * and geoCells are set here. The creator's UID and name are stored ONLY in the server-only
 * `alertAudit` record, never in the public alert.
 */
export async function POST(req: NextRequest) {
  // 1. Authenticate BEFORE the body is read or parsed.
  const authRes = await verifyResponderAuth(req);
  if (!authRes.success) return authRes.response;
  const { user } = authRes;

  // 2. Bounded body (the header is a fast reject; the real length is checked after reading).
  const declaredLength = Number(req.headers.get("content-length") ?? "0");
  if (declaredLength > ALERT_MAX_BODY_BYTES) return jsonError("Request body too large.", 413);

  let raw: string;
  try {
    raw = await req.text();
  } catch {
    return jsonError("Request body could not be read.", 400);
  }
  if (new TextEncoder().encode(raw).length > ALERT_MAX_BODY_BYTES) {
    return jsonError("Request body too large.", 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }

  // 3. Strict validation (same rules as the create dialog).
  const validated = validateNewAlert(body);
  if (!validated.ok) return jsonError(validated.error, validated.status);

  try {
    // 4. Plan: server-derived issuer, ID, timestamps, expiry and geoCells.
    const plan = planCreateAlert(
      validated.value,
      { uid: user.uid, name: resolveActorName(user), role: user.role },
      Date.now(),
    );
    if (!plan.ok) return jsonError(plan.error, 400);

    // 5. Public alert + private audit record in one atomic batch.
    const outcome = await createAlertDocuments(plan);
    if (outcome.status === "duplicate") {
      return NextResponse.json({ success: true, alertId: plan.alertId, duplicate: true }, { status: 200 });
    }
    return NextResponse.json({ success: true, alertId: plan.alertId, duplicate: false }, { status: 201 });
  } catch (err) {
    // Never log alert content or the caller; never return the internal message.
    console.error("POST /api/alerts failed:", err instanceof Error ? err.name : "unknown");
    return jsonError("Failed to publish the alert.", 500);
  }
}

/**
 * GET /api/alerts
 * Public (unauthenticated) list of active, unexpired alerts: one bounded query (at most 50),
 * an explicit allowlist projection (no creator, audit or internal fields), generic errors and a
 * short CDN cache.
 */
export async function GET() {
  try {
    const alerts = await listPublicAlerts(Date.now());
    return NextResponse.json(
      { success: true, count: alerts.length, alerts },
      { headers: { "Cache-Control": ALERT_GET_CACHE_CONTROL } },
    );
  } catch (err) {
    console.error("GET /api/alerts failed:", err instanceof Error ? err.name : "unknown");
    return NextResponse.json(
      { error: "Failed to retrieve active alerts." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
