/**
 * T6 - the browser side of the dashboard BACKUP trigger for POST /api/system/sweep.
 * It only asks the server to run its sweep (with the responder's own token); it never escalates,
 * links or writes anything itself and never sees CRON_SECRET. Pure, dependencies injected.
 */
import { SWEEP_POLICY } from "@/lib/constants/report";

export interface SweepDeps {
  getToken: (forceRefresh: boolean) => Promise<string | null>;
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
}

export type SweepOutcome =
  | { kind: "ran"; escalated: number; linked: number; flagged: number; atMs: number; moreWaiting: boolean }
  | { kind: "skipped"; reason: "running" | "throttled"; atMs: number }
  | { kind: "failed"; message: string; atMs: number };

export interface SweepBackupState {
  status: "idle" | "running" | "ok" | "skipped" | "failed";
  outcome: SweepOutcome | null;
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export async function triggerSweep(deps: SweepDeps, nowMs: () => number = Date.now): Promise<SweepOutcome> {
  const send = async (force: boolean): Promise<Response | null> => {
    const token = await deps.getToken(force);
    if (!token) return null;
    return deps.fetchImpl("/api/system/sweep", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
  };

  try {
    let res = await send(false);
    if (!res) return { kind: "failed", message: "Not signed in.", atMs: nowMs() };
    if (res.status === 401) res = (await send(true)) ?? res;

    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* not JSON */
    }
    const body = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;

    if (res.status === 503) {
      return { kind: "failed", message: "The automatic sweep is not configured on the server.", atMs: nowMs() };
    }
    if (!res.ok) {
      return { kind: "failed", message: `The sweep did not complete (HTTP ${res.status}).`, atMs: nowMs() };
    }
    if (body.ran === false) {
      return {
        kind: "skipped",
        reason: body.reason === "running" ? "running" : "throttled",
        atMs: nowMs(),
      };
    }
    const escalation = (body.escalation ?? {}) as Record<string, unknown>;
    const processing = (body.processing ?? {}) as Record<string, unknown>;
    return {
      kind: "ran",
      escalated: num(escalation.escalated),
      linked: num(processing.linked),
      flagged: num(processing.reviewFlagged),
      moreWaiting: processing.moreWaiting === true || escalation.truncated === true,
      atMs: nowMs(),
    };
  } catch {
    return { kind: "failed", message: "Could not reach the server.", atMs: nowMs() };
  }
}

/** Whether the backup should fire now: visible, online, and the interval has elapsed. */
export function shouldRunBackup(input: {
  nowMs: number;
  lastAttemptMs: number | null;
  online: boolean;
  visible: boolean;
  intervalMs?: number;
}): boolean {
  if (!input.online || !input.visible) return false;
  if (input.lastAttemptMs === null) return true;
  return input.nowMs - input.lastAttemptMs >= (input.intervalMs ?? SWEEP_POLICY.dashboardIntervalMs);
}

/** Interval with +-10% jitter so many open dashboards do not fire in lockstep. */
export function jitteredInterval(rand: () => number = Math.random, intervalMs = SWEEP_POLICY.dashboardIntervalMs): number {
  return Math.round(intervalMs * (0.9 + rand() * 0.2));
}

export function describeBackup(state: SweepBackupState, nowMs: number): string {
  const o = state.outcome;
  if (state.status === "running") return "Running a backup check from this dashboard…";
  if (!o) return "No backup check has run from this dashboard yet.";
  const mins = Math.max(0, Math.floor((nowMs - o.atMs) / 60_000));
  const when = mins < 1 ? "just now" : `${mins} min ago`;
  if (o.kind === "failed") return `Last backup check from this dashboard failed ${when}: ${o.message}`;
  if (o.kind === "skipped") {
    return `Last backup check ${when}: another sweep ran recently (${o.reason === "running" ? "in progress" : "throttled"}).`;
  }
  return `Last backup check ${when}: ${o.escalated} escalated, ${o.linked} linked, ${o.flagged} flagged for review.`;
}
