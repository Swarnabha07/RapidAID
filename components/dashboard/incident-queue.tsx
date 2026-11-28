"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { Incident } from "@/lib/types/incident";
import { UrgencyPill, StatusLabel } from "@/components/dashboard/status-pills";
import { agoLabel, isResolved } from "@/lib/utils/responder-view";
import { buildRows } from "@/lib/utils/duplicate-groups";
import { LinkedChip, RowBadges, ShowAllToggle } from "@/components/responder/queue-grouping";

const TABS = ["All incidents", "Critical", "High", "Unacknowledged", "Needs review", "In progress", "Resolved"] as const;

export function IncidentQueue({
  incidents,
  selectedId,
  onSelect,
  now,
}: {
  incidents: Incident[];
  selectedId: string | null;
  onSelect: (incident: Incident) => void;
  now: number;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("All incidents");
  const [showAll, setShowAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filtered = useMemo(() => {
    switch (tab) {
      case "Critical":
        return incidents.filter((i) => i.urgency === "Critical");
      case "High":
        return incidents.filter((i) => i.urgency === "High");
      case "Unacknowledged":
        return incidents.filter((i) => i.awaitingAcknowledgement && !isResolved(i));
      case "Needs review":
        return incidents.filter((i) => i.reviewPending);
      case "In progress":
        return incidents.filter((i) => i.status === "In progress");
      case "Resolved":
        return incidents.filter((i) => i.status === "Resolved");
      default:
        return incidents;
    }
  }, [tab, incidents]);

  // Grouping applies to the DISPLAYED list: a duplicate whose primary is filtered out or not
  // loaded is shown as a normal row. SOS reports are never grouped.
  const { rows, collapsedTotal } = useMemo(
    () => buildRows(filtered, { showAll, expandedIds, selectedId }),
    [filtered, showAll, expandedIds, selectedId]
  );

  return (
    <div className="rounded-[var(--radius-md)] border border-white/10 bg-ink-raised">
      <div className="flex flex-col gap-4 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-white">Incident queue</h2>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-text-inverse-muted">
              {incidents.filter((i) => !isResolved(i)).length} active
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-text-inverse-muted">
            Review, prioritize and coordinate medical response.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ShowAllToggle showAll={showAll} collapsedTotal={collapsedTotal} onChange={setShowAll} />
          <span className="w-fit text-[12.5px] text-text-inverse-muted">Sorted by urgency, then newest</span>
        </div>
      </div>

      <div className="scrollbar-thin flex gap-1 overflow-x-auto border-b border-white/10 px-4 pt-2">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "flex-none whitespace-nowrap rounded-t-md px-3 py-2 text-[12.5px] font-medium transition-colors",
              tab === t
                ? "border-b-2 border-brand-blue text-white"
                : "border-b-2 border-transparent text-text-inverse-muted hover:text-white"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-text-inverse-muted/70">
              <th className="px-4 py-2.5 font-medium">Incident / Category</th>
              <th className="px-3 py-2.5 font-medium">Location</th>
              <th className="px-3 py-2.5 font-medium">People</th>
              <th className="px-3 py-2.5 font-medium">Reported</th>
              <th className="px-3 py-2.5 font-medium">Reported urgency</th>
              <th className="px-3 py-2.5 font-medium">Team / Ack.</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ item: incident, child, linkedLoaded, expanded }) => (
              <tr
                key={incident.id}
                onClick={() => onSelect(incident)}
                className={cn(
                  "cursor-pointer border-t border-white/5 text-[13.5px] transition-colors",
                  selectedId === incident.id ? "bg-brand-blue/10" : "hover:bg-white/5"
                )}
              >
                <td className={cn("px-4 py-3", child && "pl-8")}>
                  <p className="font-medium text-white">{incident.id}</p>
                  <p className="text-[12px] text-text-inverse-muted">{incident.category}</p>
                  <RowBadges reviewPending={incident.reviewPending} linkedTo={incident.isDuplicateOf} />
                  {linkedLoaded > 0 && (
                    <LinkedChip
                      loaded={linkedLoaded}
                      stored={incident.linkedCount}
                      expanded={expanded}
                      onToggle={() => toggleExpanded(incident.id)}
                    />
                  )}
                </td>
                <td className="px-3 py-3 text-text-inverse-muted">
                  <p className="text-white/80">{incident.location}</p>
                  <p className="text-[12px]">{incident.zone}</p>
                </td>
                <td className="px-3 py-3 text-white/80">
                  {String(incident.peopleAffected).padStart(2, "0")}
                </td>
                <td className="px-3 py-3 text-text-inverse-muted">
                  {incident.reportedAt}
                  <p className="text-[12px]">{agoLabel(incident.createdAtMs, now)}</p>
                </td>
                <td className="px-3 py-3">
                  <UrgencyPill value={incident.urgency} />
                  {incident.isSOS && <p className="mt-1 text-[11px] font-medium text-[#ff8a8d]">SOS</p>}
                </td>
                <td className="px-3 py-3 text-text-inverse-muted">
                  {incident.team ?? "Unassigned"}
                  <p className="text-[12px]">
                    {incident.acknowledgedBy ? `Ack. ${incident.acknowledgedBy}` : "Not acknowledged"}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <StatusLabel value={incident.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <p className="border-t border-white/5 px-4 py-6 text-center text-[13px] text-text-inverse-muted">
          No incidents match this filter.
        </p>
      )}

      {/* Mobile / tablet cards */}
      <div className="divide-y divide-white/5 lg:hidden">
        {rows.map(({ item: incident, child, linkedLoaded, expanded }) => (
          <div key={incident.id}>
          <button
            onClick={() => onSelect(incident)}
            className={cn(
              "flex w-full flex-col gap-2 p-4 text-left transition-colors",
              child && "pl-8",
              selectedId === incident.id ? "bg-brand-blue/10" : "hover:bg-white/5"
            )}
          >
            <div className="flex items-center justify-between">
              <p className="font-medium text-white">{incident.id}</p>
              <UrgencyPill value={incident.urgency} />
            </div>
            <RowBadges reviewPending={incident.reviewPending} linkedTo={incident.isDuplicateOf} />
            <p className="text-[13px] text-white/80">{incident.category}</p>
            <p className="text-[12px] text-text-inverse-muted">
              {incident.location} · {incident.zone}
            </p>
            <div className="flex items-center justify-between text-[12px] text-text-inverse-muted">
              <span>{agoLabel(incident.createdAtMs, now)}</span>
              <StatusLabel value={incident.status} />
            </div>
          </button>
          {linkedLoaded > 0 && (
            <div className="px-4 pb-3">
              <LinkedChip
                loaded={linkedLoaded}
                stored={incident.linkedCount}
                expanded={expanded}
                onToggle={() => toggleExpanded(incident.id)}
              />
            </div>
          )}
          </div>
        ))}
      </div>

      <div className="border-t border-white/10 px-4 py-3 text-[12px] text-text-inverse-muted">
        Showing {rows.length} of {incidents.length} loaded incidents
        {collapsedTotal > 0 ? ` (${collapsedTotal} linked duplicate${collapsedTotal === 1 ? "" : "s"} grouped under their primary report)` : ""}.
        Urgency is as reported, raised by a recorded escalation (manual or automatic).
      </div>
    </div>
  );
}
