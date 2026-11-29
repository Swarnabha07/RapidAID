"use client";

import { Bell } from "lucide-react";
import { bellLabel } from "@/lib/utils/alert-view";

export interface AlertBellSummary {
  /** True once the listener has delivered a snapshot (so a count of 0 means "none", not "unknown"). */
  loaded: boolean;
  count: number;
  critical: number;
}

/** DOM id of the alert feed on /home. */
export const ALERT_FEED_ID = "alerts";

/**
 * The header bell. Its badge is the real number of active, unexpired alerts the device holds; it
 * shows no badge while loading or when there are none (never a permanent dot, never an unread
 * count: nothing is tracked as "read"). Activating it moves to the alert feed.
 */
export function AlertBell({ summary }: { summary: AlertBellSummary }) {
  const showBadge = summary.loaded && summary.count > 0;
  const goToFeed = () => {
    const feed = document.getElementById(ALERT_FEED_ID);
    if (!feed) return;
    feed.scrollIntoView({ behavior: "smooth", block: "start" });
    feed.focus({ preventScroll: true });
  };

  return (
    <button
      type="button"
      onClick={goToFeed}
      aria-label={bellLabel(summary)}
      title={bellLabel(summary)}
      className="relative flex h-10 w-10 items-center justify-center rounded-md border border-black/8 text-text-secondary hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
    >
      <Bell size={17} aria-hidden />
      {showBadge && (
        <span
          aria-hidden
          className={`absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white ${
            summary.critical > 0 ? "bg-critical" : "bg-brand-blue"
          }`}
        >
          {summary.count > 9 ? "9+" : summary.count}
        </span>
      )}
    </button>
  );
}
