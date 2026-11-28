/**
 * T6 - human review of duplicate suggestions: confirm, dismiss, unlink. Pure planner used by
 * POST /api/reports/[id]/duplicate inside a transaction (and unit-tested without Firestore).
 *
 * Safety rules enforced here, never in the browser:
 *  - the caller is a responder, and medical/rescue may act only on their own dashboard;
 *  - the client NEVER chooses an arbitrary primary: `primaryId` must be one of the candidates the
 *    SERVER stored when it flagged the report, and is re-validated with the same criteria as the
 *    automatic path (same category, 30 min, 0.5 km, not resolved, not itself a duplicate, ...);
 *  - SOS reports can never be linked, even by a human;
 *  - no duplicate chains: a primary cannot be a duplicate, and a report that already has linked
 *    duplicates cannot become one;
 *  - `peopleAffected` is never read or written (not added on link, not subtracted on unlink).
 */
import {
  DUPLICATE_REVIEW_REASONS,
  type DuplicateReviewReason,
} from "@/lib/constants/report";
import { evaluateCandidate } from "@/lib/server/dedupe";
import {
  arrayUnion,
  increment,
  SERVER_TIMESTAMP,
  type Patch,
  type ReportData,
} from "@/lib/server/sweep-store";

export type ReviewAction = "confirm" | "dismiss" | "unlink";

type Failure = { ok: false; status: 400 | 403 | 404 | 409; error: string };

export interface ReviewActor {
  uid: string;
  role: string;
  name: string;
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface ParsedReviewRequest {
  action: ReviewAction;
  primaryId?: string;
}

export function parseReviewBody(body: unknown): ({ ok: true } & ParsedReviewRequest) | Failure {
  if (!isPlainObject(body)) return { ok: false, status: 400, error: "Request body must be a JSON object." };
  const action = body.action;
  if (action !== "confirm" && action !== "dismiss" && action !== "unlink") {
    return { ok: false, status: 400, error: "Invalid action. Must be one of: confirm, dismiss, unlink." };
  }
  let primaryId: string | undefined;
  if (body.primaryId !== undefined && body.primaryId !== null) {
    if (typeof body.primaryId !== "string" || !ID_PATTERN.test(body.primaryId)) {
      return { ok: false, status: 400, error: "primaryId must be a report id." };
    }
    primaryId = body.primaryId;
  }
  return { ok: true, action, primaryId };
}

export interface StoredReview {
  state: string | null;
  reason: DuplicateReviewReason | null;
  candidateIds: string[];
}

export function readReview(report: ReportData): StoredReview {
  const r = report.duplicateReview;
  if (!isPlainObject(r)) return { state: null, reason: null, candidateIds: [] };
  const reason = (DUPLICATE_REVIEW_REASONS as readonly string[]).includes(r.reason as string)
    ? (r.reason as DuplicateReviewReason)
    : null;
  const ids = Array.isArray(r.candidateIds)
    ? r.candidateIds.filter((x): x is string => typeof x === "string" && ID_PATTERN.test(x))
    : [];
  return { state: typeof r.state === "string" ? r.state : null, reason, candidateIds: ids };
}

/** Checks role and dashboard ownership (same rule as planReportAction). */
export function authorizeReviewActor(actor: ReviewActor, subject: ReportData): Failure | null {
  const role = actor.role;
  if (role !== "medical" && role !== "rescue" && role !== "admin") {
    return { ok: false, status: 403, error: "Forbidden: responder privileges required." };
  }
  if (role !== "admin" && subject.assignedDashboard !== role) {
    return {
      ok: false,
      status: 403,
      error: `Forbidden: this report belongs to the ${String(subject.assignedDashboard)} dashboard.`,
    };
  }
  return null;
}

/**
 * Which primary a `confirm` refers to: chosen from the server's stored candidate list only.
 * Returns the id to load, or a failure.
 */
export function resolveConfirmPrimaryId(
  subject: ReportData,
  requested: string | undefined,
): { ok: true; primaryId: string } | Failure {
  const review = readReview(subject);
  if (review.state !== "pending") {
    return { ok: false, status: 409, error: "This report is not waiting for duplicate review." };
  }
  if (requested !== undefined) {
    if (!review.candidateIds.includes(requested)) {
      return { ok: false, status: 400, error: "primaryId is not one of the reports suggested for this review." };
    }
    return { ok: true, primaryId: requested };
  }
  if (review.candidateIds.length === 1) return { ok: true, primaryId: review.candidateIds[0] };
  if (review.candidateIds.length === 0) {
    return { ok: false, status: 409, error: "No suggested report is available to link to." };
  }
  return { ok: false, status: 400, error: "Choose which suggested report this duplicates (primaryId)." };
}

export interface ReviewPlan {
  ok: true;
  action: ReviewAction;
  subjectPatch: Patch;
  /** Report whose linked-report counter and trail change, when any. */
  primaryId: string | null;
  primaryPatch: Patch | null;
}

export function planDuplicateReview(input: {
  subjectId: string;
  subject: ReportData;
  request: ParsedReviewRequest;
  /** The primary document for confirm (loaded by the route), or for unlink (null if it is gone). */
  primaryId: string | null;
  primary: ReportData | null;
  actor: ReviewActor;
  now: Date;
  newId: () => string;
}): ReviewPlan | Failure {
  const { subjectId, subject, request, primaryId, primary, actor, now, newId } = input;
  const denied = authorizeReviewActor(actor, subject);
  if (denied) return denied;

  const iso = now.toISOString();
  const entry = (action: string, note: string | null) => ({
    id: newId(),
    action,
    actorRole: actor.role,
    actorUid: actor.uid,
    actorName: actor.name,
    note,
    timestamp: iso,
  });
  const review = readReview(subject);
  const decided = {
    reason: review.reason,
    candidateIds: review.candidateIds,
    resolvedAt: iso,
    resolvedByUid: actor.uid,
    resolvedByName: actor.name,
  };

  if (request.action === "dismiss") {
    if (review.state !== "pending") {
      return { ok: false, status: 409, error: "This report is not waiting for duplicate review." };
    }
    return {
      ok: true,
      action: "dismiss",
      primaryId: null,
      primaryPatch: null,
      subjectPatch: {
        duplicateReview: { ...decided, state: "dismissed" },
        updatedAt: SERVER_TIMESTAMP,
        activityTrail: arrayUnion(
          entry("Duplicate suggestion dismissed", "Reviewed by a responder: treated as a separate report."),
        ),
      },
    };
  }

  if (request.action === "unlink") {
    const current = subject.isDuplicateOf;
    if (typeof current !== "string" || current === "") {
      return { ok: false, status: 409, error: "This report is not linked to another report." };
    }
    const primaryPatch: Patch | null =
      primary && typeof primary.linkedReportCount === "number" && primary.linkedReportCount > 0
        ? {
            linkedReportCount: increment(-1),
            updatedAt: SERVER_TIMESTAMP,
            activityTrail: arrayUnion(entry("Linked report removed", `Report ${subjectId} was unlinked.`)),
          }
        : primary
          ? {
              updatedAt: SERVER_TIMESTAMP,
              activityTrail: arrayUnion(entry("Linked report removed", `Report ${subjectId} was unlinked.`)),
            }
          : null;
    return {
      ok: true,
      action: "unlink",
      primaryId: primary ? current : null,
      primaryPatch,
      subjectPatch: {
        isDuplicateOf: null,
        duplicateLinkedBy: null,
        duplicateReview: {
          state: "unlinked",
          previousPrimaryId: current,
          reason: review.reason,
          candidateIds: review.candidateIds,
          resolvedAt: iso,
          resolvedByUid: actor.uid,
          resolvedByName: actor.name,
        },
        updatedAt: SERVER_TIMESTAMP,
        activityTrail: arrayUnion(
          entry("Unlinked from duplicate", `Removed from ${current} by a responder; now handled as a separate report.`),
        ),
      },
    };
  }

  // confirm
  if (review.state !== "pending") {
    return { ok: false, status: 409, error: "This report is not waiting for duplicate review." };
  }
  if (subject.isSOS === true) {
    return { ok: false, status: 409, error: "SOS reports are never linked as duplicates." };
  }
  if (subject.status === "resolved") {
    return { ok: false, status: 409, error: "A resolved report cannot be linked." };
  }
  if (typeof subject.isDuplicateOf === "string" && subject.isDuplicateOf !== "") {
    return { ok: false, status: 409, error: "This report is already linked to another report." };
  }
  if (typeof subject.linkedReportCount === "number" && subject.linkedReportCount > 0) {
    return { ok: false, status: 409, error: "Other reports are linked to this one, so it cannot become a duplicate." };
  }
  if (!primaryId || !primary) {
    return { ok: false, status: 404, error: "The suggested report no longer exists." };
  }
  if (!review.candidateIds.includes(primaryId)) {
    return { ok: false, status: 400, error: "primaryId is not one of the reports suggested for this review." };
  }
  const verdict = evaluateCandidate(subjectId, subject, primaryId, primary);
  if (!verdict.ok) {
    return {
      ok: false,
      status: 409,
      error: "The suggested report can no longer be linked (it must be an unresolved, nearby report of the same category that is not itself a duplicate or under review).",
    };
  }
  const meters = Math.round(verdict.distanceKm * 1000);
  return {
    ok: true,
    action: "confirm",
    primaryId,
    subjectPatch: {
      isDuplicateOf: primaryId,
      duplicateLinkedBy: "human",
      duplicateReview: { ...decided, state: "confirmed", primaryId },
      updatedAt: SERVER_TIMESTAMP,
      activityTrail: arrayUnion(
        entry(`Confirmed duplicate of ${primaryId}`, `Confirmed by a responder (about ${meters} m apart).`),
      ),
    },
    primaryPatch: {
      linkedReportCount: increment(1),
      updatedAt: SERVER_TIMESTAMP,
      activityTrail: arrayUnion(entry("Linked report added", `Report ${subjectId} was confirmed as a duplicate.`)),
    },
  };
}
