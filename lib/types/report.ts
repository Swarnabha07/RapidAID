import type { Timestamp } from "firebase/firestore";
import type {
  Incident,
  ReportLinkFields,
  EscalationKind,
  IncidentStatus,
  Urgency as MedicalUrgency,
  TimelineEntry as MedicalTimelineEntry,
} from "@/lib/types/incident";
import type {
  RescueIncident,
  RescueStatus,
  RescueUrgency,
} from "@/lib/types/rescue";
import type {
  CitizenRequest,
  RequestUrgency,
  SyncState,
  OperationalStatus,
} from "@/lib/types/citizen-request";
import type {
  ReportCategory,
  ReportUrgency,
  ReportUrgencyWeight,
  ReportStatus,
  ReportDashboard,
  ReportProcessor,
} from "@/lib/constants/report";

// Canonical enumerations live in lib/constants/report.ts (single source of truth).
export type {
  ReportCategory,
  ReportUrgency,
  ReportUrgencyWeight,
  ReportStatus,
  ReportDashboard,
  ReportProcessor,
};

export interface ReportLocation {
  lat: number;
  lng: number;
  address?: string;
  zone?: string;
}

export interface ReportActivityEntry {
  id: string;
  action: string;
  actorRole: string;
  /** Set by the server for responder actions (trusted, from the verified token). */
  actorUid?: string;
  actorName?: string;
  note?: string | null;
  timestamp: Timestamp | string | number | Date;
}

export interface Report {
  // Core Firestore fields
  reportId: string;
  userId: string;
  category: ReportCategory;
  urgency: ReportUrgency;
  urgencyWeight: ReportUrgencyWeight;
  description: string;
  translatedDescription: string | null;
  originalLanguage: string;
  isSOS: boolean;
  location: ReportLocation;
  mediaUrl: string | null;
  /**
   * How category/urgency were produced. Citizen-created reports are always "manual" (no AI ran).
   * "on-device" / "cloud" are written only by trusted processing that really ran (T3+), or exist
   * on legacy/seed documents. Client-declared values are never trusted as proof of processing.
   */
  processedBy: ReportProcessor;
  /** AI confidence 0..1, or null when no AI ran (always null for citizen-created reports). */
  confidenceScore: number | null;
  status: ReportStatus;
  assignedDashboard: ReportDashboard;
  isDuplicateOf: string | null;
  escalated: boolean;
  escalatedAt: Timestamp | string | number | null;
  createdAt: Timestamp | string | number | Date;
  syncedAt: Timestamp | string | number | Date | null;
  updatedAt: Timestamp | string | number | Date;

  // Optional responder fields
  assignedTeamOrUnit?: string | null;
  acknowledgedAt?: Timestamp | string | number | Date | null;
  resolvedNotes?: string | null;
  activityTrail?: ReportActivityEntry[];

  // Optional triage & coordination enrichment fields
  acknowledgedBy?: string | null;
  acknowledgedByUid?: string | null;
  peopleAffected?: number;
  reportedInjuries?: string | null;
  aiTriageSummary?: string | null;
  aiTriageLabel?: string | null;
  priorityConfirmedBy?: string | null;
  /** Server-managed. Incremented on each escalation; absent until the first one. */
  escalationLevel?: number;
  /** Server-managed (T6). Set when the report has been through dedupe processing. */
  processedAt?: Timestamp | string | number | Date | null;
  reviewedBy?: string | null;
  /** Optional, citizen/responder supplied. Written only when provided. */
  accessConditions?: string | null;

  // Server-managed duplicate and escalation fields (T6). All optional: legacy documents lack them.
  /** "auto" | "manual"; absent on reports escalated before T6 (shown as "unknown"). */
  escalationType?: "auto" | "manual";
  /** What duplicate processing decided (audit only). */
  processingOutcome?: string;
  /** Who linked this report to its primary. */
  duplicateLinkedBy?: "auto" | "human" | null;
  /** Review item created by the server (pending) or the responder's decision. */
  duplicateReview?: {
    state?: string;
    reason?: string | null;
    candidateIds?: string[];
  } | null;
  /** Stored count of reports linked to this one. peopleAffected is NEVER adjusted by links. */
  linkedReportCount?: number;
}

// ---------------------------------------------------------------------------
// Timestamp & formatting helpers
// ---------------------------------------------------------------------------

function toDate(ts: Timestamp | string | number | Date | null | undefined): Date {
  if (!ts) return new Date();
  if (ts instanceof Date) return ts;
  if (typeof ts === "number") return new Date(ts);
  if (typeof ts === "string") {
    const d = new Date(ts);
    return isNaN(d.getTime()) ? new Date() : d;
  }
  if (typeof ts === "object" && "toDate" in ts && typeof ts.toDate === "function") {
    return ts.toDate();
  }
  if (typeof ts === "object" && "seconds" in ts && typeof ts.seconds === "number") {
    return new Date(ts.seconds * 1000);
  }
  return new Date();
}

function formatTimeToHHMM(dateInput: Timestamp | string | number | Date | null | undefined): string {
  const d = toDate(dateInput);
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${hours}:${mins}`;
}

function formatTimeToHHMMSS(dateInput: Timestamp | string | number | Date | null | undefined): string {
  const d = toDate(dateInput);
  const hours = String(d.getHours()).padStart(2, "0");
  const mins = String(d.getMinutes()).padStart(2, "0");
  const secs = String(d.getSeconds()).padStart(2, "0");
  return `${hours}:${mins}:${secs}`;
}

function formatTimeToAgo(dateInput: Timestamp | string | number | Date | null | undefined): string {
  const d = toDate(dateInput);
  const diffMs = Date.now() - d.getTime();
  if (diffMs < 60000) return "Just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function formatTimeToCitizenLabel(dateInput: Timestamp | string | number | Date | null | undefined): string {
  const d = toDate(dateInput);
  const now = new Date();
  const isToday =
    d.getDate() === now.getDate() &&
    d.getMonth() === now.getMonth() &&
    d.getFullYear() === now.getFullYear();

  const yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getDate() === yesterday.getDate() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getFullYear() === yesterday.getFullYear();

  const timeStr = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (isToday) return `Today, ${timeStr}`;
  if (isYesterday) return `Yesterday, ${timeStr}`;
  return `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${timeStr}`;
}

export function formatCategoryLabel(category: ReportCategory | string): string {
  switch (category) {
    case "medical":
      return "Medical Assistance";
    case "water":
      return "Food & Water";
    case "shelter":
      return "Emergency Shelter";
    case "missing_person":
      return "Missing Person Search";
    case "other":
    default:
      return "General Assistance";
  }
}

// ---------------------------------------------------------------------------
// Truthful display helpers
// ---------------------------------------------------------------------------

/** Neutral placeholder shown when a report has no stored zone. Nothing is invented. */
export const ZONE_UNKNOWN_LABEL = "Zone not determined";

/** Shown when no AI summary has been generated and stored on the report. */
export const NO_AI_SUMMARY_LABEL = "No AI triage summary has been generated for this report.";

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Human-readable location that never throws, even for legacy or partial documents.
 * Uses the stored address, otherwise the coordinates, otherwise an explicit "unavailable".
 */
export function describeLocation(
  location: Partial<ReportLocation> | null | undefined,
  style: "coordinates" | "lat-lng" = "coordinates"
): string {
  if (location?.address) return location.address;
  if (location && isFiniteNumber(location.lat) && isFiniteNumber(location.lng)) {
    return style === "coordinates"
      ? `Coordinates: ${location.lat.toFixed(4)}, ${location.lng.toFixed(4)}`
      : `Lat: ${location.lat.toFixed(3)}, Lng: ${location.lng.toFixed(3)}`;
  }
  return "Location unavailable";
}

/**
 * Truthful description of how a report was processed. It states only what the document records
 * and never names a model or implies analysis that is not stored on the report.
 */
export function describeProcessing(processedBy: ReportProcessor | string | null | undefined): string {
  switch (processedBy) {
    case "manual":
      return "Manual report, no AI processing";
    case "on-device":
      return "Processed on the submitting device (as recorded on the report)";
    case "cloud":
      return "Processed by cloud AI (as recorded on the report)";
    default:
      return "Processing source not recorded";
  }
}

// ---------------------------------------------------------------------------
// Urgency & status mappers
// ---------------------------------------------------------------------------

export function mapReportUrgencyToMedical(urgency: ReportUrgency): MedicalUrgency {
  switch (urgency) {
    case "critical":
      return "Critical";
    case "high":
      return "High";
    case "normal":
    default:
      return "Normal";
  }
}

export function mapReportUrgencyToRescue(urgency: ReportUrgency): RescueUrgency {
  switch (urgency) {
    case "critical":
      return "Critical";
    case "high":
      return "High";
    case "normal":
    default:
      return "Normal";
  }
}

export function mapReportUrgencyToCitizen(urgency: ReportUrgency): RequestUrgency {
  switch (urgency) {
    case "critical":
      return "High";
    case "high":
      return "High";
    case "normal":
    default:
      return "Low";
  }
}

export function mapReportStatusToIncidentStatus(
  status: ReportStatus,
  hasAssignedTeam: boolean
): IncidentStatus {
  switch (status) {
    case "resolved":
      return "Resolved";
    case "dispatched":
      // A unit was recorded against the report. Nothing confirms it is travelling.
      return "Assigned";
    case "in_progress":
      return "In progress";
    case "received":
    default:
      return hasAssignedTeam ? "Assigned" : "Open";
  }
}

export function mapReportStatusToRescueStatus(
  status: ReportStatus,
  hasAssignedUnit: boolean,
  isAcknowledged: boolean
): RescueStatus {
  switch (status) {
    case "resolved":
      return "Resolved";
    case "dispatched":
      return "Assigned";
    case "in_progress":
      return "In progress";
    case "received":
    default:
      if (hasAssignedUnit) return "Assigned";
      if (isAcknowledged) return "Acknowledged";
      return "Awaiting ack.";
  }
}

export function mapReportStatusToCitizenStatus(
  status: ReportStatus,
  hasAssignedTeam: boolean,
  isAcknowledged: boolean
): OperationalStatus {
  if (status === "resolved") return "Resolved";
  if (hasAssignedTeam || status === "dispatched" || status === "in_progress") {
    return "Assigned";
  }
  if (isAcknowledged) return "Acknowledged";
  return "Submitted";
}

// ---------------------------------------------------------------------------
// Document -> UI shape mappers
// ---------------------------------------------------------------------------

function toMs(ts: Timestamp | string | number | Date | null | undefined): number | null {
  if (!ts) return null;
  const ms = toDate(ts).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function validCoordinate(value: unknown): number | null {
  return isFiniteNumber(value) ? value : null;
}

/** Who performed an activity-trail action: the verified name when recorded, else the role. */
function actorLabelOf(entry: ReportActivityEntry): string {
  if (entry.actorName) return entry.actorName;
  return entry.actorRole === "citizen" || entry.actorRole === "victim" ? "Citizen" : entry.actorRole;
}

/** Duplicate and escalation facts shared by both UI shapes. Reads only what the document stores. */
export function mapReportLinkFields(report: Report): ReportLinkFields {
  const review = report.duplicateReview ?? null;
  const pending = review?.state === "pending";
  const kind: EscalationKind | null = report.escalated
    ? report.escalationType === "auto" || report.escalationType === "manual"
      ? report.escalationType
      : "unknown"
    : null;
  return {
    isDuplicateOf: typeof report.isDuplicateOf === "string" && report.isDuplicateOf ? report.isDuplicateOf : null,
    duplicateLinkedBy:
      report.duplicateLinkedBy === "auto" || report.duplicateLinkedBy === "human" ? report.duplicateLinkedBy : null,
    reviewPending: pending,
    reviewReason: pending && typeof review?.reason === "string" ? review.reason : null,
    reviewCandidateIds: pending && Array.isArray(review?.candidateIds)
      ? review.candidateIds.filter((x): x is string => typeof x === "string")
      : [],
    linkedCount:
      typeof report.linkedReportCount === "number" && report.linkedReportCount > 0 ? report.linkedReportCount : 0,
    escalationKind: kind,
  };
}

/** Timeline shared by both dashboards. Built only from what the document records. */
function buildTimeline(report: Report): MedicalTimelineEntry[] {
  const entry = (
    ts: Timestamp | string | number | Date | null | undefined,
    label: string,
    actor: string
  ): MedicalTimelineEntry => ({
    time: formatTimeToHHMMSS(ts),
    label,
    actor,
    atMs: toMs(ts),
  });

  if (report.activityTrail && report.activityTrail.length > 0) {
    return report.activityTrail.map((e) => entry(e.timestamp, e.action, actorLabelOf(e)));
  }
  return [
    entry(report.createdAt, "Report received", "Citizen portal"),
    ...(report.syncedAt ? [entry(report.syncedAt, "Incident synchronized", "Sync service")] : []),
    ...(report.acknowledgedAt
      ? [entry(report.acknowledgedAt, "Incident acknowledged", report.acknowledgedBy ?? "Responder")]
      : []),
    ...(report.assignedTeamOrUnit
      ? [entry(report.updatedAt, `${report.assignedTeamOrUnit} assigned`, report.acknowledgedBy ?? "Responder")]
      : []),
    ...(report.status === "resolved"
      ? [entry(report.updatedAt, "Incident resolved", report.acknowledgedBy ?? "Responder")]
      : []),
  ];
}

/**
 * Maps a Firestore Report document to the Incident interface expected by the Medical Dashboard.
 * Urgency is the report's urgency as submitted (raised only by a recorded escalation); nothing
 * here claims AI assessment or human confirmation that did not happen.
 */
export function mapReportToMedicalIncident(report: Report): Incident {
  const hasTeam = Boolean(report.assignedTeamOrUnit);
  const isAck = Boolean(report.acknowledgedAt || report.acknowledgedBy);
  const locationLabel = describeLocation(report.location);

  return {
    id: report.reportId,
    category: formatCategoryLabel(report.category),
    location: locationLabel,
    zone: report.location?.zone || ZONE_UNKNOWN_LABEL,
    peopleAffected: report.peopleAffected ?? 1,
    reportedAt: formatTimeToHHMM(report.createdAt),
    reportedAgo: formatTimeToAgo(report.createdAt),
    createdAtMs: toMs(report.createdAt),
    urgency: mapReportUrgencyToMedical(report.urgency),
    team: report.assignedTeamOrUnit ?? null,
    acknowledgedBy: report.acknowledgedBy ?? (isAck ? "Responder" : null),
    status: mapReportStatusToIncidentStatus(report.status, hasTeam),
    awaitingAcknowledgement: report.status === "received",
    citizenReport: report.translatedDescription || report.description,
    citizenReportTime: formatTimeToHHMMSS(report.createdAt),
    reportedInjuries: report.reportedInjuries ?? "Not reported",
    attachment: report.mediaUrl ?? undefined,
    aiTriageSummary: report.aiTriageSummary ?? NO_AI_SUMMARY_LABEL,
    escalationLevel: report.escalationLevel ?? (report.escalated ? 1 : 0),
    escalated: Boolean(report.escalated),
    escalatedAtMs: toMs(report.escalatedAt),
    isSOS: Boolean(report.isSOS),
    ...mapReportLinkFields(report),
    lat: validCoordinate(report.location?.lat),
    lng: validCoordinate(report.location?.lng),
    timeline: buildTimeline(report),
  };
}

/**
 * Maps a Firestore Report document to the RescueIncident interface expected by the Rescue Dashboard.
 * The mapper itself never hides anything; grouping of confirmed duplicates is done by the
 * tested `groupQueue` helper (lib/utils/duplicate-groups.ts) and never applies to SOS reports.
 */
export function mapReportToRescueIncident(report: Report): RescueIncident {
  const hasUnit = Boolean(report.assignedTeamOrUnit);
  const isAck = Boolean(report.acknowledgedAt || report.acknowledgedBy);
  const locationLabel = describeLocation(report.location);

  const contextLinks: string[] = [];
  if (report.isSOS) contextLinks.push("⚡ SOS Emergency Flag");
  if (report.mediaUrl) contextLinks.push("Field attachment");
  if (report.isDuplicateOf) contextLinks.push(`Linked to: ${report.isDuplicateOf}`);
  if (report.duplicateReview?.state === "pending") contextLinks.push("Possible duplicate: review needed");

  return {
    id: report.reportId,
    title: report.isSOS
      ? `SOS: Emergency ${formatCategoryLabel(report.category)}`
      : formatCategoryLabel(report.category),
    location: locationLabel,
    zone: report.location?.zone || ZONE_UNKNOWN_LABEL,
    people: report.peopleAffected ?? 1,
    extra: report.isSOS ? "SOS emergency flag" : `${report.peopleAffected ?? 1} affected`,
    urgency: mapReportUrgencyToRescue(report.urgency),
    reportedAgo: formatTimeToAgo(report.createdAt),
    createdAtMs: toMs(report.createdAt),
    unit: report.assignedTeamOrUnit ?? null,
    status: mapReportStatusToRescueStatus(report.status, hasUnit, isAck),
    awaitingAcknowledgement: report.status === "received",
    acknowledgedBy: report.acknowledgedBy ?? (isAck ? "Responder" : null),
    acknowledgedAt: report.acknowledgedAt ? formatTimeToHHMMSS(report.acknowledgedAt) : undefined,
    description: report.translatedDescription || report.description,
    accessConditions: report.accessConditions ?? null,
    aiTriageSummary: report.aiTriageSummary ?? NO_AI_SUMMARY_LABEL,
    contextLinks,
    sourceNote: `Report source: ${describeProcessing(report.processedBy)}`,
    escalationLevel: report.escalationLevel ?? (report.escalated ? 1 : 0),
    escalated: Boolean(report.escalated),
    escalatedAtMs: toMs(report.escalatedAt),
    isSOS: Boolean(report.isSOS),
    ...mapReportLinkFields(report),
    lat: validCoordinate(report.location?.lat),
    lng: validCoordinate(report.location?.lng),
    timeline: buildTimeline(report),
  };
}

/**
 * Snapshot metadata for one report document (Firestore `docSnap.metadata`). When supplied it is
 * the authoritative sync signal: a document with a pending write exists only on this device.
 */
export interface ReportSyncMeta {
  hasPendingWrites: boolean;
}

/**
 * Maps a Firestore Report document to the CitizenRequest interface expected by Citizen Portal.
 *
 * Without `meta` (legacy callers/tests) sync is inferred from `syncedAt`. With `meta` (T4) it comes
 * from Firestore itself: pending write => "Pending sync", otherwise the server has the document.
 */
export function mapReportToCitizenRequest(report: Report, meta?: ReportSyncMeta): CitizenRequest {
  const hasTeam = Boolean(report.assignedTeamOrUnit);
  const isAck = Boolean(report.acknowledgedAt || report.acknowledgedBy);
  const locationLabel = describeLocation(report.location, "lat-lng");

  const synchronized = meta ? !meta.hasPendingWrites : Boolean(report.syncedAt);
  const syncedAtMs =
    synchronized && report.syncedAt ? toDate(report.syncedAt).getTime() : null;

  return {
    id: report.reportId,
    category: formatCategoryLabel(report.category),
    location: locationLabel,
    reportedLabel: formatTimeToCitizenLabel(report.createdAt),
    urgency: mapReportUrgencyToCitizen(report.urgency),
    sync: synchronized ? "Synchronized" : "Pending sync",
    status: mapReportStatusToCitizenStatus(report.status, hasTeam, isAck),
    syncedAtMs,
  };
}
