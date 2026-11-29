"use client";

import { useSyncExternalStore } from "react";

/**
 * A shared clock for alert expiry. It never reads the time while rendering or prerendering:
 * the server snapshot and the first client snapshot are 0 ("unknown"), and the real time is
 * set when the first component subscribes (in the browser) and then every 15 seconds.
 * Consumers must treat 0 as "clock not ready" and show a loading state, not a guess.
 */
const TICK_MS = 15_000;
let snapshot = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function emit() {
  snapshot = Date.now();
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = setInterval(emit, TICK_MS);
  }
  // Set the real time right after subscribing (not during render).
  queueMicrotask(emit);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Current time in ms, or 0 until the browser clock has been read. */
export function useAlertClock(): number {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => 0,
  );
}
