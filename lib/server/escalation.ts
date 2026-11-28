/**
 * T6 - automatic escalation decision for ONE report. Pure: no Firebase, no clock, no I/O.
 *
 * This is deliberately separate from `planReportAction` (the responder-only path): automatic
 * escalation is performed by the system under the sweep's own authentication, never with a
 * responder identity, and it can only ever raise urgency.
 *
 * Policy (owner-approved):
 *  - only reports still `received` (unacknowledged) that are not escalated yet;
 *  - critical after 10 minutes, high after 20 minutes, measured from `createdAt`;
 *  - normal reports are never escalated automatically;
 *  - linked duplicates are excluded (their primary represents them);
 *  - SOS reports remain eligible;
 *  - high becomes critical, critical stays critical; urgency is never lowered;
 *  - one automatic escalation per report (the `escalated` flag and a deterministic log id).
 */
import {
  SYSTEM_ACTORS,
  escalationThresholdMinutes,
  urgencyWeightOf,
  type ReportUrgency,
} from "@/lib/constants/report";
import { toMillis } from "@/lib/server/geo-time";
import type { ReportData } from "@/lib/server/sweep-store";

export type AutoEscalationSkip =
  | "resolved"
  | "not_received"
  | "already_escalated"
  | "linked_duplicate"
  | "not_subject"
  | "invalid_time"
  | "invalid_report"
  | "not_due";

export interface AutoEscalationPlan {
  ok: true;
  /** Deterministic: one automatic escalation log per report. */
  logId: string;
  fields: Record<string, unknown>;
  incrementEscalationLevel: true;
  trailEntry: {
    id: string;
    action: string;
    actorRole: string;
    actorUid: string;
    actorName: string;
    note: string;
    timestamp: string;
  };
  escalationLog: {
    logId: string;
    reportId: string;
    type: "auto";
    reason: string;
    previousUrgency: ReportUrgency;
    newUrgency: ReportUrgency;
    actor: string;
    actorName: string;
    actorRole: string;
  };
}

export function autoEscalationLogId(reportId: string): string {
  return `auto_${reportId}`;
}

export function planAutoEscalation(input: {
  reportId: string;
  report: ReportData;
  now: Date;
  newId: () => string;
}): AutoEscalationPlan | { ok: false; reason: AutoEscalationSkip } {
  const { reportId, report, now, newId } = input;
  const skip = (reason: AutoEscalationSkip) => ({ ok: false as const, reason });

  if (report.status === "resolved") return skip("resolved");
  if (report.status !== "received") return skip("not_received");

  if (typeof report.escalated !== "boolean") return skip("invalid_report");
  const level = typeof report.escalationLevel === "number" ? report.escalationLevel : 0;
  if (report.escalated === true || level > 0) return skip("already_escalated");

  if (report.isDuplicateOf !== null && report.isDuplicateOf !== undefined && report.isDuplicateOf !== "") {
    return skip("linked_duplicate");
  }

  const urgency = report.urgency;
  const threshold = escalationThresholdMinutes(typeof urgency === "string" ? urgency : null);
  if (threshold === null) {
    return urgency === "normal" ? skip("not_subject") : skip("invalid_report");
  }

  const createdMs = toMillis(report.createdAt);
  if (createdMs === null) return skip("invalid_time");
  if (now.getTime() - createdMs < threshold * 60_000) return skip("not_due");

  const previous = urgency as ReportUrgency;
  const target: ReportUrgency = "critical"; // high -> critical; critical stays critical
  const logId = autoEscalationLogId(reportId);
  const reason = `No acknowledgement within ${threshold} minutes of the report (policy for ${previous} reports).`;
  const actor = SYSTEM_ACTORS.escalation;

  return {
    ok: true,
    logId,
    fields: {
      escalated: true,
      escalationType: "auto",
      urgency: target,
      urgencyWeight: urgencyWeightOf(target),
    },
    incrementEscalationLevel: true,
    trailEntry: {
      id: newId(),
      action: previous === target ? "Automatically escalated (still CRITICAL)" : "Automatically escalated to CRITICAL",
      actorRole: actor.role,
      actorUid: actor.uid,
      actorName: actor.name,
      note: reason,
      timestamp: now.toISOString(),
    },
    escalationLog: {
      logId,
      reportId,
      type: "auto",
      reason,
      previousUrgency: previous,
      newUrgency: target,
      actor: actor.uid,
      actorName: actor.name,
      actorRole: actor.role,
    },
  };
}
