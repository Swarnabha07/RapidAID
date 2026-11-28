/**
 * Storage abstraction for the T6 sweep. The runner (`sweep-runner.ts`) and the review route talk
 * to Firestore only through these types, so the logic can be unit-tested with an in-memory store
 * and the production implementation (`sweep-store-admin.ts`) stays a thin Admin SDK adapter.
 *
 * No Firebase import here.
 */

/** Sentinel values the Admin adapter turns into FieldValue operations. */
export type FieldOp =
  | { __op: "serverTimestamp" }
  | { __op: "increment"; by: number }
  | { __op: "arrayUnion"; values: unknown[] };

export const SERVER_TIMESTAMP: FieldOp = { __op: "serverTimestamp" };
export const increment = (by: number): FieldOp => ({ __op: "increment", by });
export const arrayUnion = (...values: unknown[]): FieldOp => ({ __op: "arrayUnion", values });

export function isFieldOp(value: unknown): value is FieldOp {
  return typeof value === "object" && value !== null && typeof (value as FieldOp).__op === "string";
}

/** Top-level field updates. Values may be plain data or a FieldOp. */
export type Patch = Record<string, unknown>;

export type ReportData = Record<string, unknown>;

export interface StoredReport {
  id: string;
  data: ReportData;
}

/** Cursor for paging reports ordered by (createdAt asc, document id asc). */
export interface PageCursor {
  createdAtMs: number;
  id: string;
}

export interface Page {
  records: StoredReport[];
  /** Cursor after the last record, or null when the page was empty. */
  nextCursor: PageCursor | null;
  /** True when the page was full, so more records may follow. */
  hasMore: boolean;
}

/** Persisted in `system/sweep` (server only; Firestore rules deny every client access). */
export interface SweepState {
  leaseUntilMs?: number;
  leaseOwner?: string | null;
  lastRunStartedAtMs?: number;
  lastRunFinishedAtMs?: number;
  lastRunOk?: boolean;
  lastTrigger?: string;
  /** createdAt (ms) up to which reports have been through duplicate processing. */
  dedupeWatermarkMs?: number;
}

export interface StoreTx {
  /** Reads a report inside the transaction; null when it does not exist. */
  getReport(id: string): Promise<ReportData | null>;
  /** Queues an update (the document must exist). All reads must happen before the first write. */
  updateReport(id: string, patch: Patch): void;
  /** Queues creation of an escalationLog document; the commit fails if the id already exists. */
  createEscalationLog(logId: string, entry: Record<string, unknown>): void;
  getSweepState(): Promise<SweepState | null>;
  setSweepState(patch: Partial<SweepState>): void;
}

export interface SweepStore {
  runTransaction<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T>;
  /** Reports created after `fromMs`, oldest first. */
  queryCreatedAfter(fromMs: number, cursor: PageCursor | null, pageSize: number): Promise<Page>;
  /** Same-category reports created in [fromMs, toMs], newest first, at most `limit`. */
  queryDedupeCandidates(
    category: string,
    fromMs: number,
    toMs: number,
    limit: number,
  ): Promise<StoredReport[]>;
  /**
   * Escalation candidates: status == received, escalated == false, urgency == `urgency`,
   * createdAt <= `beforeMs`, oldest first. Requires the (status, escalated, urgency, createdAt)
   * index; a missing index makes this throw (it is never silently replaced by another query).
   */
  queryEscalationDue(
    urgency: "critical" | "high",
    beforeMs: number,
    pageSize: number,
    cursor: PageCursor | null,
  ): Promise<Page>;
}
