"use client";

import { useEffect, useRef, useState } from "react";
import { SWEEP_POLICY } from "@/lib/constants/report";
import { requestSweep } from "@/lib/firebase/firestore";
import { useOnlineStatus } from "@/lib/hooks/use-online-status";
import { jitteredInterval, shouldRunBackup, type SweepBackupState } from "@/lib/utils/sweep-client";

/**
 * Backup trigger for the server sweep: while a responder dashboard is mounted, online and
 * visible, ask the server to run its sweep about every five minutes (the external scheduler is
 * the primary trigger; the server's lease/throttle keeps runs from overlapping). The browser only
 * asks; the server performs escalation and duplicate processing.
 */
export function useSweepBackup(): SweepBackupState {
  const online = useOnlineStatus();
  const [state, setState] = useState<SweepBackupState>({ status: "idle", outcome: null });
  const lastAttempt = useRef<number | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const visible = () => typeof document === "undefined" || document.visibilityState === "visible";

    const run = async () => {
      if (cancelled || inFlight.current) return;
      // 85% of the interval, so a jittered timer tick (>= 90%) is never skipped by the check.
      const minGap = Math.floor(SWEEP_POLICY.dashboardIntervalMs * 0.85);
      if (!shouldRunBackup({ nowMs: Date.now(), lastAttemptMs: lastAttempt.current, online, visible: visible(), intervalMs: minGap })) return;
      inFlight.current = true;
      lastAttempt.current = Date.now();
      setState((s) => ({ ...s, status: "running" }));
      const outcome = await requestSweep();
      inFlight.current = false;
      if (cancelled) return;
      setState({
        status: outcome.kind === "ran" ? "ok" : outcome.kind === "skipped" ? "skipped" : "failed",
        outcome,
      });
    };

    const schedule = () => {
      timer = setTimeout(async () => {
        await run();
        if (!cancelled) schedule();
      }, jitteredInterval());
    };

    const onVisible = () => {
      if (visible()) void run();
    };

    void run();
    schedule();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [online]);

  return state;
}
