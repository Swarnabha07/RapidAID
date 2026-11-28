/**
 * T6 - what the Escalation Watch says about a report. Pure and unit-tested.
 *
 * Everything derives from REAL stored fields: status, urgency, `createdAt`, `escalated`,
 * `escalationType`, `isDuplicateOf`. The browser never escalates and never invents a timer; the
 * thresholds only explain what the server sweep will do. Evaluation order matters: the first
 * match wins (resolved > covered by a primary > already escalated > acknowledged > not subject
 * to automatic escalation > timing).
 */
import {
  ESCALATION_POLICY,
  WATCH_POLICY,
  escalationThresholdMinutes,
} from "@/lib/constants/report";
import type { EscalationKind } from "@/lib/types/incident";

export type WatchStatus =
  | "resolved"
  | "covered_by_primary"
  | "auto_escalated"
  | "manual_escalated"
  | "escalated_unknown"
  | "acknowledged"
  | "normal_not_subject"
  | "time_unknown"
  | "awaiting"
  | "approaching"
  | "past_threshold"
  | "overdue";

export interface WatchItem {
  /** Display urgency: "Critical" | "High" | "Normal". */
  urgency: string;
  /** Display status; "Resolved" is final. */
  status: string;
  awaitingAcknowledgement: boolean;
  isDuplicateOf: string | null;
  escalated: boolean;
  escalationKind: EscalationKind | null;
  createdAtMs: number | null;
}

export interface WatchEvaluation {
  status: WatchStatus;
  thresholdMinutes: number | null;
  /** Whole minutes since the report was created (null when unknown). */
  ageMinutes: number | null;
  /** Minutes until the threshold (only while awaiting/approaching). */
  minutesUntilThreshold: number | null;
  /** Minutes beyond the threshold (past_threshold / overdue). */
  minutesPastThreshold: number | null;
}

export function evaluateWatch(item: WatchItem, nowMs: number): WatchEvaluation {
  const threshold = escalationThresholdMinutes(item.urgency.toLowerCase());
  const age = item.createdAtMs === null ? null : Math.max(0, (nowMs - item.createdAtMs) / 60_000);
  const base = {
    thresholdMinutes: threshold,
    ageMinutes: age === null ? null : Math.floor(age),
    minutesUntilThreshold: null as number | null,
    minutesPastThreshold: null as number | null,
  };
  const done = (status: WatchStatus): WatchEvaluation => ({ ...base, status });

  if (item.status === "Resolved") return done("resolved");
  if (item.isDuplicateOf) return done("covered_by_primary");
  if (item.escalated) {
    return done(
      item.escalationKind === "auto"
        ? "auto_escalated"
        : item.escalationKind === "manual"
          ? "manual_escalated"
          : "escalated_unknown",
    );
  }
  if (!item.awaitingAcknowledgement) return done("acknowledged");
  if (threshold === null) return done("normal_not_subject");
  if (age === null) return done("time_unknown");

  if (age < threshold * WATCH_POLICY.approachingFraction) {
    return { ...base, status: "awaiting", minutesUntilThreshold: Math.ceil(threshold - age) };
  }
  if (age < threshold) {
    return { ...base, status: "approaching", minutesUntilThreshold: Math.ceil(threshold - age) };
  }
  const past = age - threshold;
  if (past < WATCH_POLICY.overdueGraceMinutes) {
    return { ...base, status: "past_threshold", minutesPastThreshold: Math.floor(past) };
  }
  return { ...base, status: "overdue", minutesPastThreshold: Math.floor(past) };
}

export const WATCH_STATUS_LABEL: Record<WatchStatus, string> = {
  resolved: "Resolved",
  covered_by_primary: "Covered by linked primary report",
  auto_escalated: "Escalated automatically",
  manual_escalated: "Escalated manually",
  escalated_unknown: "Escalated (type not recorded)",
  acknowledged: "Acknowledged",
  normal_not_subject: "Normal urgency: not escalated automatically",
  time_unknown: "Report time unknown",
  awaiting: "Awaiting acknowledgement",
  approaching: "Approaching escalation threshold",
  past_threshold: "Past threshold: next sweep should escalate",
  overdue: "Overdue: escalation may be delayed",
};

export type WatchTone = "neutral" | "good" | "warn" | "bad";

export const WATCH_STATUS_TONE: Record<WatchStatus, WatchTone> = {
  resolved: "good",
  covered_by_primary: "neutral",
  auto_escalated: "warn",
  manual_escalated: "warn",
  escalated_unknown: "warn",
  acknowledged: "good",
  normal_not_subject: "neutral",
  time_unknown: "neutral",
  awaiting: "neutral",
  approaching: "warn",
  past_threshold: "warn",
  overdue: "bad",
};

/** One-line explanation, with qualified wording for saved (cached) data. */
export function describeWatch(e: WatchEvaluation, fromCache: boolean): string {
  const cache = fromCache ? " Based on saved data the server has not confirmed." : "";
  switch (e.status) {
    case "awaiting":
    case "approaching":
      return `Will be escalated automatically in about ${e.minutesUntilThreshold} min if still unacknowledged (policy: ${e.thresholdMinutes} min).${cache}`;
    case "past_threshold":
      return `Reached the ${e.thresholdMinutes}-minute threshold ${e.minutesPastThreshold} min ago. The next sweep (every ${ESCALATION_POLICY.sweepIntervalMinutes} min) should escalate it.${cache}`;
    case "overdue":
      return `${e.minutesPastThreshold} min past the ${e.thresholdMinutes}-minute threshold and still not escalated. The sweep may be delayed or not running: acknowledge or escalate manually if needed.${cache}`;
    case "covered_by_primary":
      return "Linked as a duplicate. Its primary report carries the escalation; linked duplicates are not escalated automatically.";
    case "auto_escalated":
      return "The system escalated this report because it was not acknowledged in time.";
    case "manual_escalated":
      return "A responder escalated this report.";
    case "escalated_unknown":
      return "Escalated before the escalation type was recorded (legacy report).";
    case "normal_not_subject":
      return "Only critical and high reports are escalated automatically.";
    case "acknowledged":
      return "Acknowledged, so it is no longer awaiting automatic escalation.";
    case "resolved":
      return "Resolved.";
    default:
      return "The report time is not available, so no timing can be shown.";
  }
}

export type WatchSummary = Record<WatchStatus, number>;

export function summarizeWatch(items: readonly WatchItem[], nowMs: number): WatchSummary {
  const out = Object.fromEntries(
    (Object.keys(WATCH_STATUS_LABEL) as WatchStatus[]).map((k) => [k, 0]),
  ) as WatchSummary;
  for (const item of items) out[evaluateWatch(item, nowMs).status] += 1;
  return out;
}
