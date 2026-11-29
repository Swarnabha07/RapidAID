/**
 * T7 - pure alert planning (no Firebase import): the public document, the private audit record,
 * the idempotent ID and the cancellation decision. The Admin adapter only persists the result.
 *
 * Privacy rule: the PUBLIC document never contains the creator's UID or name. They go to the
 * server-only `alertAudit` record, together with the cancelling actor.
 */
import { createHash, randomUUID } from "node:crypto";
import {
  ALERT_DURATION_MS,
  ALERT_ISSUER_FALLBACK,
  ALERT_ISSUER_LABELS,
  type AlertIssuerRole,
  type AlertSeverity,
} from "@/lib/constants/alert";
import { computeGeoCells } from "@/lib/utils/alert-geo";
import type { LatLng } from "@/lib/utils/geo";
import type { ValidatedNewAlert } from "@/lib/validation/alert";

/** Verified caller, taken from the ID token (never from the request body). */
export interface AlertActor {
  uid: string;
  name: string;
  role: string;
}

/** Role label shown publicly. Unknown roles fall back to a neutral label. */
export function issuerLabelForRole(role: string): string {
  return Object.prototype.hasOwnProperty.call(ALERT_ISSUER_LABELS, role)
    ? ALERT_ISSUER_LABELS[role as AlertIssuerRole]
    : ALERT_ISSUER_FALLBACK;
}

/**
 * Deterministic ID for a request ID: sha256(uid + ":" + requestId). Two users sending the same
 * requestId get different alerts; the same user retrying gets the same one. Without a requestId
 * a random ID is used (so a retry then creates a second alert).
 */
export function alertIdFor(uid: string, requestId: string | null, random: () => string = randomUUID): string {
  if (requestId) {
    return `al_${createHash("sha256").update(`${uid}:${requestId}`).digest("hex").slice(0, 32)}`;
  }
  return `al_${random().replace(/-/g, "")}`;
}

export interface PublicAlertDocument {
  alertId: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  area: string;
  coordinates: LatLng | null;
  radiusKm: number | null;
  geoCells: string[];
  active: true;
  issuedBy: string;
  createdAt: Date;
  expiresAt: Date;
}

export interface AlertAuditDocument {
  alertId: string;
  createdByUid: string;
  createdByName: string;
  createdByRole: string;
  requestId: string | null;
  createdAt: Date;
}

export type CreateAlertPlan =
  | {
      ok: true;
      alertId: string;
      /** True when the ID came from a requestId, so an existing document means "already created". */
      idempotent: boolean;
      publicDoc: PublicAlertDocument;
      auditDoc: AlertAuditDocument;
    }
  | { ok: false; error: string };

/**
 * Builds both documents from VALIDATED input. Timestamps come from `nowMs` (the server clock);
 * `active` is always true; geoCells are computed here, never accepted from the caller.
 */
export function planCreateAlert(
  input: ValidatedNewAlert,
  actor: AlertActor,
  nowMs: number,
  random: () => string = randomUUID,
): CreateAlertPlan {
  let geoCells: string[] = [];
  if (input.coordinates && input.radiusKm !== null) {
    const geo = computeGeoCells(input.coordinates, input.radiusKm);
    if (!geo.ok) return { ok: false, error: geo.error };
    geoCells = geo.cells;
  }

  const durationMs = Math.round(input.durationHours * 60 * 60 * 1000);
  // Defence in depth: the validator already enforces this range.
  const boundedMs = Math.min(ALERT_DURATION_MS.max, Math.max(ALERT_DURATION_MS.min, durationMs));
  const alertId = alertIdFor(actor.uid, input.requestId, random);
  const createdAt = new Date(nowMs);
  const expiresAt = new Date(nowMs + boundedMs);

  return {
    ok: true,
    alertId,
    idempotent: input.requestId !== null,
    publicDoc: {
      alertId,
      title: input.title,
      message: input.message,
      severity: input.severity,
      area: input.area,
      coordinates: input.coordinates,
      radiusKm: input.radiusKm,
      geoCells,
      active: true,
      issuedBy: issuerLabelForRole(actor.role),
      createdAt,
      expiresAt,
    },
    auditDoc: {
      alertId,
      createdByUid: actor.uid,
      createdByName: actor.name,
      createdByRole: actor.role,
      requestId: input.requestId,
      createdAt,
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Cancellation
// ---------------------------------------------------------------------------------------------

/** The part of a stored alert that the cancel decision needs. */
export interface StoredAlertState {
  active: unknown;
  expiresAtMs: number | null;
}

export type CancelPlan =
  /** Missing or already expired: reported the same way (404), nothing is written. */
  | { kind: "not_found" }
  /** Already cancelled: success without writing, so a retry never overwrites the audit record. */
  | { kind: "already_cancelled" }
  | {
      kind: "cancel";
      publicPatch: { active: false };
      auditPatch: {
        cancelledAt: Date;
        cancelledByUid: string;
        cancelledByName: string;
        cancelledByRole: string;
        cancelReason: string | null;
      };
    };

export function planCancelAlert(
  existing: StoredAlertState | null,
  actor: AlertActor,
  reason: string | null,
  nowMs: number,
): CancelPlan {
  if (!existing) return { kind: "not_found" };
  if (existing.active === false) return { kind: "already_cancelled" };
  if (existing.expiresAtMs === null || existing.expiresAtMs <= nowMs) return { kind: "not_found" };
  return {
    kind: "cancel",
    publicPatch: { active: false },
    auditPatch: {
      cancelledAt: new Date(nowMs),
      cancelledByUid: actor.uid,
      cancelledByName: actor.name,
      cancelledByRole: actor.role,
      cancelReason: reason,
    },
  };
}
