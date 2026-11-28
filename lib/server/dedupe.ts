/**
 * T6 - duplicate matching and the decision for ONE newly arrived report. Pure: no Firebase, no
 * clock, no I/O. The sweep runner supplies the candidates and applies the decision inside a
 * transaction.
 *
 * Rules (owner-approved):
 *  - same category, at most 30 minutes older, at most 0.5 km away (Haversine);
 *  - SOS reports are never linked or merged, in either role (as the new report or as the primary);
 *  - a primary is never resolved, never itself a duplicate (no chains), never awaiting review;
 *  - ONLY an unambiguous match is linked automatically: exactly one eligible primary AND the new
 *    report's urgency is not higher than the primary's; everything else goes to human review;
 *  - a truncated candidate scan never links automatically.
 *
 * Nothing here touches `peopleAffected`: independent reports may describe overlapping people, so
 * counts are never summed or adjusted (owner decision).
 */
import {
  DEDUPE_POLICY,
  REPORT_CATEGORIES,
  REPORT_URGENCIES,
  urgencyWeightOf,
  type DuplicateReviewReason,
  type ReportCategory,
  type ReportUrgency,
} from "@/lib/constants/report";
import { coordinatesOf, haversineKm, toMillis } from "@/lib/server/geo-time";
import type { ReportData, StoredReport } from "@/lib/server/sweep-store";

export type ProcessingOutcome =
  | "linked"
  | "review"
  | "no_match"
  | "sos_excluded"
  | "invalid_location"
  | "invalid_report"
  | "scan_truncated";

export type DedupeDecision =
  | {
      kind: "mark";
      outcome: Exclude<ProcessingOutcome, "linked" | "review">;
    }
  | { kind: "link"; primaryId: string; distanceKm: number }
  | { kind: "review"; reason: DuplicateReviewReason; candidateIds: string[] };

export function isProcessed(report: ReportData): boolean {
  return report.processedAt !== undefined && report.processedAt !== null;
}

function isCategory(value: unknown): value is ReportCategory {
  return typeof value === "string" && (REPORT_CATEGORIES as readonly string[]).includes(value);
}

/** Urgency weight of a stored report; unknown values count as normal (never as higher). */
export function weightOf(report: ReportData): number {
  const u = report.urgency;
  return urgencyWeightOf(
    typeof u === "string" && (REPORT_URGENCIES as readonly string[]).includes(u) ? (u as ReportUrgency) : "normal",
  );
}

export type CandidateVerdict =
  | { ok: true; distanceKm: number; ageMs: number }
  | { ok: false; why: string };

/**
 * Whether `candidate` may be the primary of `subject`. Used by the sweep, again inside the
 * transaction, and by the human review route, so both paths apply identical criteria.
 */
export function evaluateCandidate(
  subjectId: string,
  subject: ReportData,
  candidateId: string,
  candidate: ReportData,
): CandidateVerdict {
  if (candidateId === subjectId) return { ok: false, why: "same_report" };
  if (candidate.isSOS === true) return { ok: false, why: "candidate_sos" };
  if (subject.isSOS === true) return { ok: false, why: "subject_sos" };
  if (!isCategory(subject.category) || candidate.category !== subject.category) {
    return { ok: false, why: "category" };
  }
  if (candidate.status === "resolved") return { ok: false, why: "candidate_resolved" };
  if (candidate.status !== "received" && candidate.status !== "in_progress" && candidate.status !== "dispatched") {
    return { ok: false, why: "candidate_status" };
  }
  if (candidate.isDuplicateOf !== null && candidate.isDuplicateOf !== undefined && candidate.isDuplicateOf !== "") {
    return { ok: false, why: "candidate_is_duplicate" };
  }
  const review = candidate.duplicateReview as { state?: unknown } | null | undefined;
  if (review && review.state === "pending") return { ok: false, why: "candidate_pending_review" };
  if (!isProcessed(candidate)) return { ok: false, why: "candidate_unprocessed" };

  const subjectMs = toMillis(subject.createdAt);
  const candidateMs = toMillis(candidate.createdAt);
  if (subjectMs === null || candidateMs === null) return { ok: false, why: "time" };
  // The primary must be the older report (ties broken by id so exactly one of two is primary).
  if (candidateMs > subjectMs || (candidateMs === subjectMs && candidateId >= subjectId)) {
    return { ok: false, why: "not_older" };
  }
  const ageMs = subjectMs - candidateMs;
  if (ageMs > DEDUPE_POLICY.windowMinutes * 60_000) return { ok: false, why: "window" };

  const a = coordinatesOf(subject);
  const b = coordinatesOf(candidate);
  if (!a || !b) return { ok: false, why: "location" };
  const distanceKm = haversineKm(a, b);
  if (distanceKm > DEDUPE_POLICY.radiusKm) return { ok: false, why: "distance" };
  return { ok: true, distanceKm, ageMs };
}

/** Whether the candidate scan can matter for this report (SOS / invalid reports never link). */
export function needsCandidateScan(subject: ReportData): boolean {
  return (
    subject.isSOS !== true &&
    isCategory(subject.category) &&
    toMillis(subject.createdAt) !== null &&
    coordinatesOf(subject) !== null
  );
}

/**
 * Decides what to do with a newly arrived report.
 * `candidates` are same-category reports from the scan window; `scanTruncated` says the scan hit
 * its limit (so the list may be incomplete).
 */
export function planDedupe(
  subjectId: string,
  subject: ReportData,
  candidates: readonly StoredReport[],
  scanTruncated: boolean,
): DedupeDecision {
  if (subject.isSOS === true) return { kind: "mark", outcome: "sos_excluded" };
  if (!isCategory(subject.category) || toMillis(subject.createdAt) === null) {
    return { kind: "mark", outcome: "invalid_report" };
  }
  if (!coordinatesOf(subject)) return { kind: "mark", outcome: "invalid_location" };

  const matches: Array<{ id: string; data: ReportData; distanceKm: number; ageMs: number }> = [];
  for (const c of candidates) {
    const verdict = evaluateCandidate(subjectId, subject, c.id, c.data);
    if (verdict.ok) matches.push({ id: c.id, data: c.data, distanceKm: verdict.distanceKm, ageMs: verdict.ageMs });
  }
  // Nearest first, then most recent, then id: a stable, explainable order.
  matches.sort((x, y) => x.distanceKm - y.distanceKm || x.ageMs - y.ageMs || (x.id < y.id ? -1 : 1));
  const candidateIds = matches.slice(0, DEDUPE_POLICY.maxReviewCandidates).map((m) => m.id);

  if (matches.length === 0) {
    return { kind: "mark", outcome: scanTruncated ? "scan_truncated" : "no_match" };
  }
  if (scanTruncated) return { kind: "review", reason: "truncated_scan", candidateIds };
  // A report a responder has already worked on (or escalated) is never hidden automatically.
  if (subject.status !== "received" || subject.escalated === true) {
    return { kind: "review", reason: "subject_already_actioned", candidateIds };
  }
  if (matches.length > 1) return { kind: "review", reason: "ambiguous", candidateIds };

  const only = matches[0];
  if (weightOf(subject) > weightOf(only.data)) {
    return { kind: "review", reason: "higher_urgency", candidateIds };
  }
  return { kind: "link", primaryId: only.id, distanceKm: only.distanceKm };
}
