/**
 * T6 - the sweep: duplicate processing pass + automatic escalation pass, guarded by a lease and a
 * throttle. It talks to Firestore only through `SweepStore`, so it is unit-tested with an
 * in-memory store; the production store is `sweep-store-admin.ts` (Admin SDK).
 *
 * Failure policy:
 *  - the two passes are independent: a failing duplicate pass never stops escalations (a delayed
 *    escalation is worse than a delayed duplicate link);
 *  - an unexpected failure is reported, never swallowed: `ok` becomes false and the route answers
 *    with a non-2xx status;
 *  - a missing index is reported as such, never replaced by an unbounded or unordered query;
 *  - the response carries counts and error codes only: no report content, names or locations.
 */
import {
  DEDUPE_POLICY,
  ESCALATION_POLICY,
  SWEEP_POLICY,
  SYSTEM_ACTORS,
  escalationThresholdMinutes,
} from "@/lib/constants/report";
import {
  isProcessed,
  needsCandidateScan,
  planDedupe,
  type ProcessingOutcome,
} from "@/lib/server/dedupe";
import { planAutoEscalation } from "@/lib/server/escalation";
import { toMillis } from "@/lib/server/geo-time";
import { planLeaseAcquire, planLeaseRelease } from "@/lib/server/sweep-lease";
import {
  SERVER_TIMESTAMP,
  arrayUnion,
  increment,
  type Page,
  type StoredReport,
  type SweepState,
  type SweepStore,
} from "@/lib/server/sweep-store";

export interface SweepDeps {
  store: SweepStore;
  now: () => Date;
  newId: () => string;
}

export type SweepTrigger = "cron" | "responder";

export interface ProcessingCounts {
  /** Reports that went through duplicate processing in this run. */
  examined: number;
  alreadyProcessed: number;
  linked: number;
  reviewFlagged: number;
  noMatch: number;
  sosExcluded: number;
  invalid: number;
  scanTruncated: number;
  missing: number;
  failed: number;
  /** More unprocessed reports remain (batch limit / page cap / time budget). */
  moreWaiting: boolean;
}

export interface EscalationCounts {
  examined: number;
  escalated: number;
  skippedLinkedDuplicate: number;
  skippedOther: number;
  failed: number;
  /** More due reports may exist beyond the page cap (they are picked up by a later run). */
  truncated: boolean;
}

export interface SweepRunResult {
  ran: boolean;
  /** Set when `ran` is false. */
  reason?: "running" | "throttled";
  retryAfterSeconds?: number;
  ok: boolean;
  trigger: SweepTrigger;
  durationMs: number;
  budgetExhausted: boolean;
  processing: ProcessingCounts;
  escalation: EscalationCounts;
  /** Machine-readable error codes only (no report content). */
  errors: string[];
}

export const emptyProcessingCounts = (): ProcessingCounts => ({
  examined: 0,
  alreadyProcessed: 0,
  linked: 0,
  reviewFlagged: 0,
  noMatch: 0,
  sosExcluded: 0,
  invalid: 0,
  scanTruncated: 0,
  missing: 0,
  failed: 0,
  moreWaiting: false,
});

export const emptyEscalationCounts = (): EscalationCounts => ({
  examined: 0,
  escalated: 0,
  skippedLinkedDuplicate: 0,
  skippedOther: 0,
  failed: 0,
  truncated: false,
});

/** Whether a Firestore error means "this query needs a composite index that does not exist". */
export function isMissingIndexError(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { code?: unknown; message?: unknown };
  if (e.code === 9 || e.code === "failed-precondition" || e.code === "FAILED_PRECONDITION") return true;
  return typeof e.message === "string" && /requires an index|FAILED_PRECONDITION/i.test(e.message);
}

// ---------------------------------------------------------------------------
// Duplicate processing pass
// ---------------------------------------------------------------------------

type SubjectResult = ProcessingOutcome | "already_processed" | "missing";

async function processSubject(deps: SweepDeps, rec: StoredReport): Promise<SubjectResult> {
  const { store, now, newId } = deps;
  const id = rec.id;

  // Candidates are read outside the transaction (queries are bounded and cheap there); the
  // subject and the chosen primary are re-read and re-validated INSIDE it.
  let candidates: StoredReport[] = [];
  let truncated = false;
  if (needsCandidateScan(rec.data)) {
    const createdMs = toMillis(rec.data.createdAt) as number;
    const found = await store.queryDedupeCandidates(
      rec.data.category as string,
      createdMs - DEDUPE_POLICY.windowMinutes * 60_000,
      createdMs,
      DEDUPE_POLICY.scanLimit + 1,
    );
    truncated = found.length > DEDUPE_POLICY.scanLimit;
    candidates = found.slice(0, DEDUPE_POLICY.scanLimit);
  }

  return store.runTransaction(async (tx): Promise<SubjectResult> => {
    const fresh = await tx.getReport(id);
    if (!fresh) return "missing";
    // Idempotency guard: a report is processed at most once.
    if (isProcessed(fresh)) return "already_processed";

    let cands = candidates.slice();
    const verified = new Set<string>();
    let decision = planDedupe(id, fresh, cands, truncated);
    // Re-read each chosen primary inside the transaction and plan again with its fresh data.
    while (decision.kind === "link" && !verified.has(decision.primaryId)) {
      const primaryId = decision.primaryId;
      verified.add(primaryId);
      const freshPrimary = await tx.getReport(primaryId);
      cands = cands.filter((c) => c.id !== primaryId);
      if (freshPrimary) cands.push({ id: primaryId, data: freshPrimary });
      decision = planDedupe(id, fresh, cands, truncated);
    }

    const nowDate = now();
    const iso = nowDate.toISOString();

    if (decision.kind === "mark") {
      tx.updateReport(id, { processedAt: SERVER_TIMESTAMP, processingOutcome: decision.outcome });
      return decision.outcome;
    }

    const actor = SYSTEM_ACTORS.dedupe;
    const trail = (action: string, note: string) => ({
      id: newId(),
      action,
      actorRole: actor.role,
      actorUid: actor.uid,
      actorName: actor.name,
      note,
      timestamp: iso,
    });

    if (decision.kind === "review") {
      tx.updateReport(id, {
        processedAt: SERVER_TIMESTAMP,
        processingOutcome: "review",
        duplicateReview: {
          state: "pending",
          reason: decision.reason,
          candidateIds: decision.candidateIds,
          flaggedAt: iso,
        },
        updatedAt: SERVER_TIMESTAMP,
        activityTrail: arrayUnion(
          trail("Possible duplicate flagged for review", "Not linked automatically; a responder decides."),
        ),
      });
      return "review";
    }

    // decision.kind === "link": exactly one eligible primary, verified inside this transaction.
    const meters = Math.round(decision.distanceKm * 1000);
    tx.updateReport(id, {
      isDuplicateOf: decision.primaryId,
      duplicateLinkedBy: "auto",
      duplicateReview: null,
      processedAt: SERVER_TIMESTAMP,
      processingOutcome: "linked",
      updatedAt: SERVER_TIMESTAMP,
      activityTrail: arrayUnion(
        trail(
          `Linked as duplicate of ${decision.primaryId}`,
          `Same category, within ${DEDUPE_POLICY.windowMinutes} minutes and ${DEDUPE_POLICY.radiusKm} km (about ${meters} m apart).`,
        ),
      ),
    });
    // peopleAffected is deliberately NOT changed on either report.
    tx.updateReport(decision.primaryId, {
      linkedReportCount: increment(1),
      updatedAt: SERVER_TIMESTAMP,
      activityTrail: arrayUnion(
        trail("Linked report added", `Report ${id} was linked to this report as a likely duplicate.`),
      ),
    });
    return "linked";
  });
}

export async function runProcessingPass(
  deps: SweepDeps,
  state: SweepState | null,
  deadlineMs: number,
): Promise<{ counts: ProcessingCounts; watermarkMs: number | undefined; budgetExhausted: boolean; errors: string[] }> {
  const counts = emptyProcessingCounts();
  const errors: string[] = [];
  const nowMs = deps.now().getTime();
  const start = state?.dedupeWatermarkMs ?? nowMs - DEDUPE_POLICY.initialLookbackHours * 3_600_000;
  const from = start - DEDUPE_POLICY.watermarkOverlapSeconds * 1000;
  let watermark = start;
  let budgetExhausted = false;
  let cursor = null as Page["nextCursor"];
  let pages = 0;
  let handled = 0;

  scan: while (pages < DEDUPE_POLICY.maxPages) {
    let page: Page;
    try {
      page = await deps.store.queryCreatedAfter(from, cursor, DEDUPE_POLICY.pageSize);
    } catch (err) {
      counts.failed += 1;
      errors.push(isMissingIndexError(err) ? "dedupe_index_missing" : "dedupe_query_failed");
      break;
    }
    pages += 1;
    for (const rec of page.records) {
      const createdMs = toMillis(rec.data.createdAt);
      if (createdMs === null) continue; // cannot be ordered; never blocks the watermark
      if (deps.now().getTime() > deadlineMs) {
        budgetExhausted = true;
        counts.moreWaiting = true;
        break scan;
      }
      if (isProcessed(rec.data)) {
        counts.alreadyProcessed += 1;
        watermark = Math.max(watermark, createdMs);
        continue;
      }
      if (handled >= DEDUPE_POLICY.batchLimit) {
        counts.moreWaiting = true;
        break scan;
      }
      let result: SubjectResult;
      try {
        result = await processSubject(deps, rec);
      } catch (err) {
        // Stop at the first failure so older reports are never skipped past; the watermark stays
        // behind this report and the next run retries it.
        counts.failed += 1;
        errors.push(isMissingIndexError(err) ? "dedupe_index_missing" : "dedupe_failed");
        break scan;
      }
      handled += 1;
      watermark = Math.max(watermark, createdMs);
      switch (result) {
        case "already_processed":
          counts.alreadyProcessed += 1;
          break;
        case "missing":
          counts.missing += 1;
          break;
        case "linked":
          counts.examined += 1;
          counts.linked += 1;
          break;
        case "review":
          counts.examined += 1;
          counts.reviewFlagged += 1;
          break;
        case "no_match":
          counts.examined += 1;
          counts.noMatch += 1;
          break;
        case "sos_excluded":
          counts.examined += 1;
          counts.sosExcluded += 1;
          break;
        case "scan_truncated":
          counts.examined += 1;
          counts.scanTruncated += 1;
          break;
        default:
          counts.examined += 1;
          counts.invalid += 1;
      }
    }
    if (!page.hasMore) break;
    cursor = page.nextCursor;
    if (pages >= DEDUPE_POLICY.maxPages) counts.moreWaiting = true;
  }

  return {
    counts,
    watermarkMs: watermark > start ? watermark : undefined,
    budgetExhausted,
    errors,
  };
}

// ---------------------------------------------------------------------------
// Automatic escalation pass
// ---------------------------------------------------------------------------

type EscalationResult = "escalated" | "linked_duplicate" | "other";

async function escalateOne(deps: SweepDeps, id: string): Promise<EscalationResult> {
  const { store, now, newId } = deps;
  return store.runTransaction(async (tx): Promise<EscalationResult> => {
    const fresh = await tx.getReport(id);
    if (!fresh) return "other";
    // Re-decided on the fresh document: a responder may have acknowledged, resolved, escalated
    // or linked it since the query ran.
    const plan = planAutoEscalation({ reportId: id, report: fresh, now: now(), newId });
    if (!plan.ok) return plan.reason === "linked_duplicate" ? "linked_duplicate" : "other";
    tx.updateReport(id, {
      ...plan.fields,
      escalatedAt: SERVER_TIMESTAMP,
      escalationLevel: increment(1),
      updatedAt: SERVER_TIMESTAMP,
      activityTrail: arrayUnion(plan.trailEntry),
    });
    // Deterministic id: a second attempt can never create a second automatic log entry.
    tx.createEscalationLog(plan.logId, { ...plan.escalationLog, triggeredAt: SERVER_TIMESTAMP });
    return "escalated";
  });
}

export async function runEscalationPass(
  deps: SweepDeps,
  deadlineMs: number,
): Promise<{ counts: EscalationCounts; budgetExhausted: boolean; errors: string[] }> {
  const counts = emptyEscalationCounts();
  const errors: string[] = [];
  let budgetExhausted = false;

  for (const urgency of ["critical", "high"] as const) {
    const threshold = escalationThresholdMinutes(urgency) as number;
    const before = deps.now().getTime() - threshold * 60_000;
    let cursor = null as Page["nextCursor"];
    let pages = 0;

    for (;;) {
      let page: Page;
      try {
        page = await deps.store.queryEscalationDue(urgency, before, SWEEP_POLICY.escalationPageSize, cursor);
      } catch (err) {
        // No fallback query: an unordered / unbounded scan would be unsafe. Report and stop.
        counts.failed += 1;
        errors.push(isMissingIndexError(err) ? "escalation_index_missing" : "escalation_query_failed");
        return { counts, budgetExhausted, errors };
      }
      pages += 1;
      for (const rec of page.records) {
        if (deps.now().getTime() > deadlineMs) {
          budgetExhausted = true;
          counts.truncated = true;
          return { counts, budgetExhausted, errors };
        }
        counts.examined += 1;
        try {
          const r = await escalateOne(deps, rec.id);
          if (r === "escalated") counts.escalated += 1;
          else if (r === "linked_duplicate") counts.skippedLinkedDuplicate += 1;
          else counts.skippedOther += 1;
        } catch {
          counts.failed += 1;
          if (!errors.includes("escalation_failed")) errors.push("escalation_failed");
        }
      }
      if (!page.hasMore) break;
      if (pages >= SWEEP_POLICY.escalationMaxPages) {
        counts.truncated = true;
        break;
      }
      cursor = page.nextCursor;
    }
  }
  return { counts, budgetExhausted, errors };
}

// ---------------------------------------------------------------------------
// The sweep
// ---------------------------------------------------------------------------

export async function runSweep(deps: SweepDeps, trigger: SweepTrigger): Promise<SweepRunResult> {
  const started = deps.now().getTime();
  const owner = deps.newId();
  const base = {
    trigger,
    processing: emptyProcessingCounts(),
    escalation: emptyEscalationCounts(),
    errors: [] as string[],
    budgetExhausted: false,
  };

  // 1. Lease + throttle, decided and written in ONE transaction.
  let state: SweepState | null = null;
  const lease = await deps.store.runTransaction(async (tx) => {
    state = await tx.getSweepState();
    const plan = planLeaseAcquire(state, started, owner, trigger);
    if (plan.acquired) tx.setSweepState(plan.patch);
    return plan;
  });
  if (!lease.acquired) {
    return {
      ...base,
      ran: false,
      reason: lease.reason,
      retryAfterSeconds: lease.retryAfterSeconds,
      ok: true,
      durationMs: deps.now().getTime() - started,
    };
  }

  const deadline = started + SWEEP_POLICY.runBudgetMs;
  const errors: string[] = [];
  let processing = emptyProcessingCounts();
  let escalation = emptyEscalationCounts();
  let budgetExhausted = false;
  let watermarkMs: number | undefined;

  // 2. Duplicate pass, then escalation pass. Independent: one failing never skips the other.
  try {
    const p = await runProcessingPass(deps, state, deadline);
    processing = p.counts;
    watermarkMs = p.watermarkMs;
    budgetExhausted = budgetExhausted || p.budgetExhausted;
    errors.push(...p.errors);
  } catch {
    errors.push("dedupe_failed");
  }
  try {
    const e = await runEscalationPass(deps, deadline);
    escalation = e.counts;
    budgetExhausted = budgetExhausted || e.budgetExhausted;
    errors.push(...e.errors);
  } catch {
    errors.push("escalation_failed");
  }

  const ok = errors.length === 0 && processing.failed === 0 && escalation.failed === 0;

  // 3. Release the lease (only if this run still owns it) and persist the watermark.
  try {
    await deps.store.runTransaction(async (tx) => {
      const current = await tx.getSweepState();
      const release = planLeaseRelease(current, owner, deps.now().getTime(), {
        ok,
        dedupeWatermarkMs: watermarkMs,
      });
      if (release.released) tx.setSweepState(release.patch);
    });
  } catch {
    // The lease simply expires; the watermark is re-derived from processedAt on the next run.
    errors.push("lease_release_failed");
  }

  return {
    ran: true,
    ok: ok && !errors.includes("lease_release_failed"),
    trigger,
    durationMs: deps.now().getTime() - started,
    budgetExhausted,
    processing,
    escalation,
    errors,
  };
}

/** Informational: the cadence the owner should configure in the external scheduler. */
export const RECOMMENDED_SCHEDULE_MINUTES = ESCALATION_POLICY.sweepIntervalMinutes;
