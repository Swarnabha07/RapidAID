import { ESCALATION_POLICY } from "@/lib/constants/report";
import { cn } from "@/lib/utils";
import {
  WATCH_STATUS_LABEL,
  WATCH_STATUS_TONE,
  describeWatch,
  evaluateWatch,
  summarizeWatch,
  type WatchItem,
  type WatchStatus,
  type WatchTone,
} from "@/lib/utils/escalation-watch";
import { describeBackup, type SweepBackupState } from "@/lib/utils/sweep-client";

const TONE_CLASS: Record<WatchTone, string> = {
  neutral: "bg-white/10 text-text-inverse-muted",
  good: "bg-normal-soft text-[#5fd996]",
  warn: "bg-high-soft text-[#ffb36b]",
  bad: "bg-critical-soft text-[#ff8a8d]",
};

export function WatchBadge({ status }: { status: WatchStatus }) {
  return (
    <span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px] font-medium", TONE_CLASS[WATCH_STATUS_TONE[status]])}>
      {WATCH_STATUS_LABEL[status]}
    </span>
  );
}

/** Status + one-line explanation of ONE report. */
export function WatchForItem({ item, now, fromCache }: { item: WatchItem; now: number; fromCache: boolean }) {
  const evaluation = evaluateWatch(item, now);
  return (
    <div>
      <WatchBadge status={evaluation.status} />
      <p className="mt-2 text-[12px] leading-relaxed text-text-inverse-muted">{describeWatch(evaluation, fromCache)}</p>
    </div>
  );
}

const SUMMARY_ORDER: WatchStatus[] = [
  "overdue",
  "past_threshold",
  "approaching",
  "awaiting",
  "auto_escalated",
  "manual_escalated",
  "escalated_unknown",
  "acknowledged",
  "covered_by_primary",
  "normal_not_subject",
  "time_unknown",
  "resolved",
];

/** Counts of the LOADED reports by watch status (zero rows are hidden). */
export function WatchSummary({ items, now, fromCache }: { items: readonly WatchItem[]; now: number; fromCache: boolean }) {
  const summary = summarizeWatch(items, now);
  const rows = SUMMARY_ORDER.filter((s) => summary[s] > 0);
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wide text-text-inverse-muted/70">
        Loaded reports by status{fromCache ? " (saved data)" : ""}
      </p>
      {rows.length === 0 ? (
        <p className="mt-2 text-[12px] text-text-inverse-muted">No loaded reports.</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {rows.map((s) => (
            <li key={s} className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-text-inverse-muted">{WATCH_STATUS_LABEL[s]}</span>
              <span className="font-medium text-white">{summary[s]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** How automatic escalation really works, plus what THIS dashboard's backup trigger last saw. */
export function WatchFootnote({ backup, now }: { backup: SweepBackupState; now: number }) {
  return (
    <div className="mt-4 space-y-1 border-t border-white/10 pt-3 text-[11px] text-text-inverse-muted">
      <p>
        Policy: unacknowledged critical reports escalate after {ESCALATION_POLICY.criticalAfterMinutes} min and high
        reports after {ESCALATION_POLICY.highAfterMinutes} min (from the report time). Normal reports are never
        escalated automatically.
      </p>
      <p>
        A server sweep checks about every {ESCALATION_POLICY.sweepIntervalMinutes} min, started by an external scheduler
        with this dashboard as backup. It is not real-time and depends on that scheduler being configured.
      </p>
      <p className={backup.status === "failed" ? "text-[#ffb36b]" : undefined}>{describeBackup(backup, now)}</p>
    </div>
  );
}
