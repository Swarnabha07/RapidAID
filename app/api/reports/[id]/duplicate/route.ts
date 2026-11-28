import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { verifyResponderAuth, resolveActorName, jsonError } from "@/lib/firebase/server-auth";
import {
  authorizeReviewActor,
  parseReviewBody,
  planDuplicateReview,
  resolveConfirmPrimaryId,
} from "@/lib/server/duplicate-review";
import { toAdminUpdate } from "@/lib/server/sweep-store-admin";

class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const MAX_BODY_BYTES = 2_000;

/**
 * POST /api/reports/[id]/duplicate
 *
 * Human review of a duplicate suggestion. Body: { action: "confirm" | "dismiss" | "unlink",
 * primaryId? }. `primaryId` is only accepted when it is one of the candidates the SERVER stored
 * on the report; the client can never choose an arbitrary primary. Everything (role, dashboard,
 * SOS exclusion, same-category / 30 min / 0.5 km re-check, no chains) is validated inside a
 * transaction. peopleAffected is never touched.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authRes = await verifyResponderAuth(req);
  if (!authRes.success) return authRes.response;

  const { id: reportId } = await params;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(reportId)) return jsonError("Invalid report ID.", 400);

  if (Number(req.headers.get("content-length") ?? "0") > MAX_BODY_BYTES) {
    return jsonError("Request body too large.", 413);
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Request body must be valid JSON.", 400);
  }
  const parsed = parseReviewBody(body);
  if (!parsed.ok) return jsonError(parsed.error, parsed.status);

  const actor = {
    uid: authRes.user.uid,
    role: authRes.user.role,
    name: resolveActorName(authRes.user),
  };

  try {
    const subjectRef = adminDb.collection("reports").doc(reportId);
    const result = await adminDb.runTransaction(async (tx) => {
      const subjectSnap = await tx.get(subjectRef);
      if (!subjectSnap.exists) throw new HttpError(404, `Report '${reportId}' not found`);
      const subject = subjectSnap.data() ?? {};

      const denied = authorizeReviewActor(actor, subject);
      if (denied) throw new HttpError(denied.status, denied.error);

      let primaryId: string | null = null;
      if (parsed.action === "confirm") {
        const r = resolveConfirmPrimaryId(subject, parsed.primaryId);
        if (!r.ok) throw new HttpError(r.status, r.error);
        primaryId = r.primaryId;
      } else if (parsed.action === "unlink" && typeof subject.isDuplicateOf === "string" && subject.isDuplicateOf) {
        primaryId = subject.isDuplicateOf;
      }
      const primaryRef = primaryId ? adminDb.collection("reports").doc(primaryId) : null;
      const primarySnap = primaryRef ? await tx.get(primaryRef) : null;
      const primary = primarySnap && primarySnap.exists ? (primarySnap.data() ?? {}) : null;

      const plan = planDuplicateReview({
        subjectId: reportId,
        subject,
        request: parsed,
        primaryId,
        primary,
        actor,
        now: new Date(),
        newId: randomUUID,
      });
      if (!plan.ok) throw new HttpError(plan.status, plan.error);

      tx.update(subjectRef, toAdminUpdate(plan.subjectPatch));
      if (plan.primaryPatch && plan.primaryId) {
        tx.update(adminDb.collection("reports").doc(plan.primaryId), toAdminUpdate(plan.primaryPatch));
      }
      return { action: plan.action };
    });

    return NextResponse.json({ success: true, reportId, ...result });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.message, err.status);
    console.error("POST /api/reports/[id]/duplicate error:", err instanceof Error ? err.name : "unknown");
    return jsonError("Failed to update the duplicate review", 500);
  }
}
