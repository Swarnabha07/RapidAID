import { WatchFootnote, WatchForItem, WatchSummary } from "@/components/responder/watch-parts";
import type { RescueIncident } from "@/lib/types/rescue";
import { clockLabel, elapsedLabel, oldestAwaiting } from "@/lib/utils/responder-view";
import type { SweepBackupState } from "@/lib/utils/sweep-client";

export function AcknowledgementWatch({
  incidents,
  selected,
  now,
  fromCache,
  backup,
}: {
  incidents: readonly RescueIncident[];
  selected: RescueIncident | null;
  now: number;
  fromCache: boolean;
  backup: SweepBackupState;
}) {
  const oldest = oldestAwaiting(incidents);

  return (
    <div className="rounded-[var(--radius-md)] border border-white/10 bg-ink-raised p-4">
      <h2 className="text-[15px] font-semibold text-white">Escalation watch</h2>

      {selected && (
        <div className="mt-2">
          <p className="text-[12.5px] text-text-inverse-muted">Selected · {selected.id}</p>
          <div className="mt-2">
            <WatchForItem item={selected} now={now} fromCache={fromCache} />
          </div>
        </div>
      )}

      {oldest ? (
        <div className="mt-4 border-t border-white/10 pt-3">
          <p className="text-[12px] text-text-inverse-muted">
            Oldest awaiting acknowledgement · {oldest.id} · reported {oldest.urgency.toLowerCase()}
          </p>
          <p className="mt-1 text-2xl font-semibold text-[#ffb36b]">{elapsedLabel(oldest.createdAtMs, now)}</p>
          <p className="text-[11px] text-text-inverse-muted">Reported at {clockLabel(oldest.createdAtMs)}</p>
        </div>
      ) : (
        <p className="mt-3 text-[13px] text-text-inverse-muted">No reports are awaiting acknowledgement.</p>
      )}

      <div className="mt-4 border-t border-white/10 pt-3">
        <WatchSummary items={incidents} now={now} fromCache={fromCache} />
      </div>
      <WatchFootnote backup={backup} now={now} />
    </div>
  );
}
