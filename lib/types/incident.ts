/**
 * UI shapes for the responder dashboards. They are produced ONLY by the mappers in
 * lib/types/report.ts from real Firestore reports. This file holds no sample data (T5 removed it).
 */
export type Urgency = "Critical" | "High" | "Normal";

export type IncidentStatus = "Open" | "Assigned" | "In progress" | "Resolved";

export interface TimelineEntry {
  /** HH:MM:SS (local time) of the entry. */
  time: string;
  label: string;
  actor: string;
  /** Epoch milliseconds, used to order the activity feed. */
  atMs: number | null;
}

/** How a report was escalated: "unknown" = escalated before T6 recorded the type. */
export type EscalationKind = "auto" | "manual" | "unknown";

/**
 * Server-managed duplicate / escalation facts, mapped from the document by lib/types/report.ts.
 * Shared by both dashboards. Nothing here is computed in the browser from guesses.
 */
export interface ReportLinkFields {
  /** Primary report this one is linked to as a duplicate, or null. */
  isDuplicateOf: string | null;
  duplicateLinkedBy: "auto" | "human" | null;
  /** True while a responder still has to confirm or dismiss a duplicate suggestion. */
  reviewPending: boolean;
  reviewReason: string | null;
  /** Report ids suggested BY THE SERVER for the pending review (never client-chosen). */
  reviewCandidateIds: string[];
  /** Stored count of reports linked to this one (may exceed the loaded ones). */
  linkedCount: number;
  /** Null when the report was never escalated. */
  escalationKind: EscalationKind | null;
}

export interface Incident extends ReportLinkFields {
  id: string;
  category: string;
  location: string;
  zone: string;
  peopleAffected: number;
  reportedAt: string;
  reportedAgo: string;
  createdAtMs: number | null;
  /** The report's urgency as submitted, raised only by a recorded escalation. Not AI-assessed. */
  urgency: Urgency;
  team: string | null;
  acknowledgedBy: string | null;
  status: IncidentStatus;
  /** True while the report is still `received` (the escalation policy's "unacknowledged"). */
  awaitingAcknowledgement: boolean;
  citizenReport: string;
  citizenReportTime: string;
  reportedInjuries: string;
  attachment?: string;
  /** Stored triage text, or NO_AI_SUMMARY_LABEL when none exists. */
  aiTriageSummary: string;
  escalationLevel: number;
  escalated: boolean;
  escalatedAtMs: number | null;
  isSOS: boolean;
  lat: number | null;
  lng: number | null;
  timeline: TimelineEntry[];
}
