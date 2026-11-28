"use client";

import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { RESCUE_VIEW, type RescueIncident } from "@/lib/types/rescue";
import { agoLabel, isResolved } from "@/lib/utils/responder-view";
import { buildRows } from "@/lib/utils/duplicate-groups";
import { LinkedChip, RowBadges, ShowAllToggle } from "@/components/responder/queue-grouping";

const URGENCY_CLASS: Record<string, string> = {
  Critical: "text-[#ff8a8d]",
  High: "text-[#ffb36b]",
  Normal: "text-[#e8cb57]",
};

const SELECT_CLASS =
  "h-8 rounded-md border border-white/10 bg-ink-raised px-2.5 text-[12px] text-text-inverse-muted hover:text-white focus:outline-none focus:ring-1 focus:ring-brand-blue";

type PriorityFilter = "all" | "Critical" | "High" | "Normal";
type StatusFilter = "all" | "open" | "resolved" | "review";

export function IncidentQueue({
  incidents,
  selectedId,
  onSelect,
  now,
}: {
  incidents: RescueIncident[];
  selectedId: string | null;
  onSelect: (incident: RescueIncident) => void;
  now: number;
}) {
  const [priority, setPriority] = useState<PriorityFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const toggleExpanded = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const filtered = useMemo(
    () =>
      incidents.filter(
        (i) =>
          (priority === "all" || i.urgency === priority) &&
          (status === "all" ||
            (status === "review" ? i.reviewPending : status === "resolved" ? isResolved(i) : !isResolved(i)))
      ),
    [incidents, priority, status]
  );

  // Grouping applies to the DISPLAYED list; SOS reports and duplicates whose primary is not
  // displayed are never collapsed.
  const { rows, collapsedTotal } = useMemo(
    () => buildRows(filtered, { showAll, expandedIds, selectedId }),
    [filtered, showAll, expandedIds, selectedId]
  );

  return (
    <div className="rounded-[var(--radius-md)] border border-white/10 bg-ink-raised">
      <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-semibold text-white">{RESCUE_VIEW.queueTitle}</h2>
          <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-text-inverse-muted">
            {rows.length} shown
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="rescue-priority-filter">Filter by urgency</label>
          <select
            id="rescue-priority-filter"
            value={priority}
            onChange={(e) => setPriority(e.target.value as PriorityFilter)}
            className={SELECT_CLASS}
          >
            <option value="all">All urgencies</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Normal">Normal</option>
          </select>
          <label className="sr-only" htmlFor="rescue-status-filter">Filter by status</label>
          <select
            id="rescue-status-filter"
            value={status}
            onChange={(e) => setStatus(e.target.value as StatusFilter)}
            className={SELECT_CLASS}
          >
            <option value="all">All incidents</option>
            <option value="open">Open incidents</option>
            <option value="resolved">Resolved</option>
            <option value="review">Needs duplicate review</option>
          </select>
          <ShowAllToggle showAll={showAll} collapsedTotal={collapsedTotal} onChange={setShowAll} />
        </div>
      </div>

      {/* Desktop table */}
      <div className="hidden overflow-x-auto xl:block">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-text-inverse-muted/70">
              <th className="px-4 py-2.5 font-medium">Incident</th>
              <th className="px-3 py-2.5 font-medium">Location</th>
              <th className="px-3 py-2.5 font-medium">People</th>
              <th className="px-3 py-2.5 font-medium">Reported urgency</th>
              <th className="px-3 py-2.5 font-medium">Reported</th>
              <th className="px-3 py-2.5 font-medium">Unit</th>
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
                  <p className="text-[12px] text-text-inverse-muted">{incident.title}</p>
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
                <td className="px-3 py-3 text-text-inverse-muted">{incident.location}</td>
                <td className="px-3 py-3 text-white/80">{String(incident.people).padStart(2, "0")}</td>
                <td className={cn("px-3 py-3 font-medium", URGENCY_CLASS[incident.urgency])}>
                  {incident.urgency}
                  {incident.isSOS && <span className="ml-1.5 text-[11px] text-[#ff8a8d]">SOS</span>}
                </td>
                <td className="px-3 py-3 text-text-inverse-muted">{agoLabel(incident.createdAtMs, now)}</td>
                <td className="px-3 py-3 text-text-inverse-muted">{incident.unit ?? "Unassigned"}</td>
                <td className="px-3 py-3 text-white/80">{incident.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && (
        <p className="border-t border-white/5 px-4 py-6 text-center text-[13px] text-text-inverse-muted">
          No incidents match these filters.
        </p>
      )}

      {/* Mobile / tablet cards */}
      <div className="divide-y divide-white/5 xl:hidden">
        {rows.map(({ item: incident, child, linkedLoaded, expanded }) => (
          <div key={incident.id}>
          <button
            onClick={() => onSelect(incident)}
            className={cn(
              "flex w-full flex-col gap-1.5 p-4 text-left transition-colors",
              child && "pl-8",
              selectedId === incident.id ? "bg-brand-blue/10" : "hover:bg-white/5"
            )}
          >
            <div className="flex items-center justify-between">
              <p className="font-medium text-white">{incident.id}</p>
              <span className={cn("text-[13px] font-medium", URGENCY_CLASS[incident.urgency])}>
                {incident.urgency}
                {incident.isSOS ? " · SOS" : ""}
              </span>
            </div>
            <p className="text-[13px] text-white/80">{incident.title}</p>
            <p className="text-[12px] text-text-inverse-muted">
              {incident.location} · {String(incident.people).padStart(2, "0")} people
            </p>
            <RowBadges reviewPending={incident.reviewPending} linkedTo={incident.isDuplicateOf} />
            <div className="flex items-center justify-between text-[12px] text-text-inverse-muted">
              <span>{incident.unit ?? "Unassigned"}</span>
              <span>{incident.status}</span>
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

      <p className="border-t border-white/10 px-4 py-3 text-[12px] text-text-inverse-muted">
        Showing {rows.length} of {incidents.length} loaded incidents, sorted by urgency then newest
        {collapsedTotal > 0 ? ` (${collapsedTotal} linked duplicate${collapsedTotal === 1 ? "" : "s"} grouped under their primary report)` : ""}.
        Urgency is as reported, raised by a recorded escalation (manual or automatic); responders make operational decisions.
      </p>
    </div>
  );
}
