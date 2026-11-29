import { NextRequest, NextResponse } from "next/server";
import { ALERT_MAX_BODY_BYTES } from "@/lib/constants/alert";
import { jsonError, resolveActorName, verifyResponderAuth } from "@/lib/firebase/server-auth";
import { cancelAlertDocuments } from "@/lib/server/alert-store-admin";
import { validateCancelAlert } from "@/lib/validation/alert";

/**
 * PATCH /api/alerts/[id]
 * Cancels an alert. Body: { action: "cancel", reason? }. Any responder may cancel any alert.
 *
 * The public alert only gets `active: false`; the cancelling actor and the reason are stored in
 * the server-only `alertAudit` record. Idempotent: cancelling a cancelled alert succeeds without
 * writing. A missing or already expired alert is reported as 404 either way. Nothing else about
 * an alert can be changed (there is no edit).
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authRes = await verifyResponderAuth(req);
  if (!authRes.success) return authRes.response;
  const { user } = authRes;

  const { id: alertId } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(alertId)) return jsonError("Invalid alert ID.", 400);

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

  const validated = validateCancelAlert(body);
  if (!validated.ok) return jsonError(validated.error, validated.status);

  try {
    const outcome = await cancelAlertDocuments(
      alertId,
      { uid: user.uid, name: resolveActorName(user), role: user.role },
      validated.value.reason,
      Date.now(),
    );
    if (outcome === "not_found") return jsonError("Alert not found or already expired.", 404);
    return NextResponse.json({
      success: true,
      alertId,
      alreadyCancelled: outcome === "already_cancelled",
    });
  } catch (err) {
    console.error("PATCH /api/alerts/[id] failed:", err instanceof Error ? err.name : "unknown");
    return jsonError("Failed to cancel the alert.", 500);
  }
}
