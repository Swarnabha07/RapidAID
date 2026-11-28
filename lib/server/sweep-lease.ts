/**
 * T6 - lease and throttle for the sweep. Pure: the caller reads the state document inside a
 * transaction, asks for a plan, and writes the result in the same transaction, so two overlapping
 * triggers cannot both acquire the lease.
 */
import { SWEEP_POLICY } from "@/lib/constants/report";
import type { SweepState } from "@/lib/server/sweep-store";

export type LeasePlan =
  | { acquired: true; patch: Partial<SweepState> }
  | { acquired: false; reason: "running" | "throttled"; retryAfterSeconds: number };

export function planLeaseAcquire(
  state: SweepState | null,
  nowMs: number,
  owner: string,
  trigger: string,
): LeasePlan {
  const leaseUntil = state?.leaseUntilMs ?? 0;
  if (leaseUntil > nowMs) {
    return { acquired: false, reason: "running", retryAfterSeconds: Math.ceil((leaseUntil - nowMs) / 1000) };
  }
  const lastStart = state?.lastRunStartedAtMs ?? 0;
  const earliest = lastStart + SWEEP_POLICY.throttleSeconds * 1000;
  // A start time in the future (clock skew) is ignored so it can never block runs for long.
  if (lastStart > 0 && lastStart <= nowMs && earliest > nowMs) {
    return { acquired: false, reason: "throttled", retryAfterSeconds: Math.ceil((earliest - nowMs) / 1000) };
  }
  return {
    acquired: true,
    patch: {
      leaseOwner: owner,
      leaseUntilMs: nowMs + SWEEP_POLICY.leaseSeconds * 1000,
      lastRunStartedAtMs: nowMs,
      lastTrigger: trigger,
    },
  };
}

/** Releases the lease only if this run still owns it (an expired lease may have been taken over). */
export function planLeaseRelease(
  state: SweepState | null,
  owner: string,
  nowMs: number,
  result: { ok: boolean; dedupeWatermarkMs?: number },
): { released: boolean; patch: Partial<SweepState> } {
  if (!state || state.leaseOwner !== owner) return { released: false, patch: {} };
  const patch: Partial<SweepState> = {
    leaseOwner: null,
    leaseUntilMs: 0,
    lastRunFinishedAtMs: nowMs,
    lastRunOk: result.ok,
  };
  if (typeof result.dedupeWatermarkMs === "number") {
    const previous = state.dedupeWatermarkMs ?? 0;
    // The watermark only moves forward.
    patch.dedupeWatermarkMs = Math.max(previous, result.dedupeWatermarkMs);
  }
  return { released: true, patch };
}
