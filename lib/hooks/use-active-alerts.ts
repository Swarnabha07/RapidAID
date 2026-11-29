"use client";

import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { subscribeToActiveAlerts } from "@/lib/firebase/alerts";
import { useAlertClock } from "@/lib/hooks/use-alert-clock";
import {
  alertsReducer,
  countCritical,
  initialAlertsState,
  visibleAlerts,
  type AlertsErrorInfo,
} from "@/lib/utils/alert-view";
import type { AlertView } from "@/lib/types/alert";

export interface ActiveAlerts {
  status: "loading" | "ready" | "error";
  /** Unexpired alerts, most severe first, then newest. Re-evaluated on a timer, so alerts drop off when they expire. */
  alerts: AlertView[];
  count: number;
  /** Alerts the listener delivered that have since expired (removed from `alerts` by the clock). */
  expiredCount: number;
  criticalCount: number;
  /** The last snapshot came from the device cache: the server has not confirmed it. */
  fromCache: boolean;
  truncated: boolean;
  skipped: number;
  error: AlertsErrorInfo | null;
  /** The clock used for expiry, so the UI shows consistent "expires in" text. */
  now: number;
  retry: () => void;
}

/**
 * Subscribes to the alert listener and exposes an honest state: loading (no snapshot yet) ->
 * ready (real data, maybe empty) -> error. No sample data is ever substituted. The listener is
 * removed on unmount.
 */
export function useActiveAlerts(): ActiveAlerts {
  const [state, dispatch] = useReducer(alertsReducer, undefined, initialAlertsState);
  const [attempt, setAttempt] = useState(0);
  const now = useAlertClock(); // 0 until the browser clock is read (never Date.now() in render)

  useEffect(() => {
    const unsubscribe = subscribeToActiveAlerts(
      (alerts, meta) => dispatch({ type: "snapshot", alerts, meta }),
      (error) => dispatch({ type: "error", error }),
    );
    return unsubscribe;
  }, [attempt]);

  const retry = useCallback(() => {
    dispatch({ type: "reset" });
    setAttempt((n) => n + 1);
  }, []);

  const clockReady = now > 0;
  const alerts = useMemo(() => (clockReady ? visibleAlerts(state.alerts, now) : []), [clockReady, state.alerts, now]);
  // Without a clock, expiry cannot be judged: stay in "loading" rather than show unfiltered alerts.
  const status = clockReady ? state.status : "loading";

  return {
    status,
    alerts,
    count: alerts.length,
    expiredCount: clockReady ? Math.max(0, state.alerts.length - alerts.length) : 0,
    criticalCount: countCritical(alerts),
    fromCache: status === "ready" && state.fromCache,
    truncated: state.truncated,
    skipped: state.skipped,
    error: state.error,
    now,
    retry,
  };
}
