/**
 * T7 - the thin Firebase Admin adapter for alerts (server only). Decisions live in the pure
 * modules (`alert-plan`, `alert-public`); this file only reads and writes.
 *
 * Collections: `alerts` (public read via rules, server-only write) and `alertAudit` (no client
 * access: the default-deny rule applies, and no rule is added for it).
 */
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { ALERT_AUDIT_COLLECTION, ALERT_COLLECTION, ALERT_LIST_LIMIT } from "@/lib/constants/alert";
import { toMillis } from "@/lib/server/geo-time";
import { planCancelAlert, type AlertActor, type CreateAlertPlan } from "@/lib/server/alert-plan";
import { toPublicAlerts } from "@/lib/server/alert-public";
import type { LegacyAlertRead, PublicAlert } from "@/lib/types/alert";

export type CreateAlertOutcome = { status: "created" } | { status: "duplicate" };

function isAlreadyExists(err: unknown): boolean {
  // gRPC ALREADY_EXISTS (6); only the numeric/string code is inspected, never the message.
  const code = (err as { code?: unknown })?.code;
  return code === 6 || code === "already-exists";
}

/**
 * Creates the public alert and its audit record in ONE atomic batch. `create` fails if the alert
 * already exists, so an existing alert is never overwritten. With an idempotent ID, an existing
 * document is reported as `duplicate` (the same caller retrying); otherwise the error is thrown.
 */
export async function createAlertDocuments(
  plan: Extract<CreateAlertPlan, { ok: true }>,
): Promise<CreateAlertOutcome> {
  const { publicDoc, auditDoc, alertId } = plan;
  const batch = adminDb.batch();
  batch.create(adminDb.collection(ALERT_COLLECTION).doc(alertId), {
    ...publicDoc,
    createdAt: Timestamp.fromDate(publicDoc.createdAt),
    expiresAt: Timestamp.fromDate(publicDoc.expiresAt),
  });
  batch.create(adminDb.collection(ALERT_AUDIT_COLLECTION).doc(alertId), {
    ...auditDoc,
    createdAt: Timestamp.fromDate(auditDoc.createdAt),
  });
  try {
    await batch.commit();
    return { status: "created" };
  } catch (err) {
    if (plan.idempotent && isAlreadyExists(err)) return { status: "duplicate" };
    throw err;
  }
}

/**
 * Active, unexpired alerts: one bounded query (`expiresAt > now`, ascending, limit 50) served by
 * the existing single-field index, then the explicit public projection. Cancelled alerts are
 * filtered after the query (a composite index would be needed to filter them in it), so they can
 * occupy slots until they expire.
 */
export async function listPublicAlerts(nowMs: number): Promise<PublicAlert[]> {
  const snap = await adminDb
    .collection(ALERT_COLLECTION)
    .where("expiresAt", ">", Timestamp.fromMillis(nowMs))
    .orderBy("expiresAt", "asc")
    .limit(ALERT_LIST_LIMIT)
    .get();
  return toPublicAlerts(
    snap.docs.map((d) => ({ id: d.id, data: d.data() as LegacyAlertRead })),
    nowMs,
  );
}

export type CancelAlertOutcome = "cancelled" | "already_cancelled" | "not_found";

/**
 * Cancels an alert inside a transaction: the public document only gets `active: false`; who
 * cancelled it and why go to the private audit record. Repeating the call writes nothing.
 */
export async function cancelAlertDocuments(
  alertId: string,
  actor: AlertActor,
  reason: string | null,
  nowMs: number,
): Promise<CancelAlertOutcome> {
  const alertRef = adminDb.collection(ALERT_COLLECTION).doc(alertId);
  const auditRef = adminDb.collection(ALERT_AUDIT_COLLECTION).doc(alertId);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(alertRef);
    const data = snap.exists ? (snap.data() as LegacyAlertRead) : null;
    const plan = planCancelAlert(
      data ? { active: data.active, expiresAtMs: toMillis(data.expiresAt) } : null,
      actor,
      reason,
      nowMs,
    );
    if (plan.kind === "not_found") return "not_found";
    if (plan.kind === "already_cancelled") return "already_cancelled";
    tx.update(alertRef, {
      active: plan.publicPatch.active,
    });
    // merge: legacy alerts have no audit record yet, and a new one must not lose earlier fields.
    tx.set(
      auditRef,
      {
        alertId,
        cancelledAt: Timestamp.fromDate(plan.auditPatch.cancelledAt),
        cancelledByUid: plan.auditPatch.cancelledByUid,
        cancelledByName: plan.auditPatch.cancelledByName,
        cancelledByRole: plan.auditPatch.cancelledByRole,
        cancelReason: plan.auditPatch.cancelReason,
      },
      { merge: true },
    );
    return "cancelled";
  });
}
