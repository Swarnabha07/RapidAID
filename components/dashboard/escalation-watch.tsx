import { Badge } from "@/components/ui/badge";
import { WatchFootnote, WatchForItem, WatchSummary } from "@/components/responder/watch-parts";
import type { Incident } from "@/lib/types/incident";
import { clockLabel, elapsedLabel, isResolved } from "@/lib/utils/responder-view";
import type { SweepBackupState } from "@/lib/utils/sweep-client";

export function EscalationWatch({
  incident,
  incidents,
  now,
  fromCache,
  backup,
}: {
  incident: Incident | null;
  incidents: readonly Incident[];
  now: number;
  fromCache: boolean;
  backup: SweepBackupState;
}) {
  const waiting = incident ? incident.awaitingAcknowledgement && !isResolved(incident) : false;

  return (
    <div className="rounded-[var(--radius-md)] border border-white/10 bg-ink-raised p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[15px] font-semibold text-white">Escalation watch</h2>
        {incident &&
          (incident.escalationLevel > 0 ? (
            <Badge tone="high">Level {incident.escalationLevel}</Badge>
          ) : (
            <Badge tone="normal">Not escalated</Badge>
          ))}
      </div>

      {incident ? (
        <>
          <p className="mt-1 text-[13px] text-text-inverse-muted">{incident.id}</p>
          <div className="mt-3">
            <WatchForItem item={incident} now={now} fromCache={fromCache} />
          </div>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">
            <div>
              <p className="text-[11px] text-text-inverse-muted">Since report</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {isResolved(incident) ? "—" : elapsedLabel(incident.createdAtMs, now)}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-inverse-muted">Awaiting ack.</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {waiting ? elapsedLabel(incident.createdAtMs, now) : "—"}
              </p>
            </div>
            <div>
              <p className="text-[11px] text-text-inverse-muted">Escalated at</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {incident.escalated ? clockLabel(incident.escalatedAtMs) : "—"}
              </p>
            </div>
          </div>
        </>
      ) : (
        <p className="mt-2 text-[13px] text-text-inverse-muted">Select an incident to see its timings.</p>
      )}

      <div className="mt-4 border-t border-white/10 pt-3">
        <WatchSummary items={incidents} now={now} fromCache={fromCache} />
      </div>
      <WatchFootnote backup={backup} now={now} />
    </div>
  );
}
