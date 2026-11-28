"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { linkedLabel } from "@/lib/utils/duplicate-groups";

/** "N linked reports" disclosure on a primary row. Stops the click so it does not select the row. */
export function LinkedChip({
  loaded,
  stored,
  expanded,
  onToggle,
}: {
  loaded: number;
  stored: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-text-inverse-muted hover:text-white"
    >
      {expanded ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
      {linkedLabel(loaded, Math.max(stored, loaded))}
    </button>
  );
}

/** Small row badges: needs-review and linked-duplicate markers. */
export function RowBadges({ reviewPending, linkedTo }: { reviewPending: boolean; linkedTo: string | null }) {
  if (!reviewPending && !linkedTo) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {reviewPending && (
        <span className="rounded-full bg-high-soft px-2 py-0.5 text-[11px] font-medium text-[#ffb36b]">Needs review</span>
      )}
      {linkedTo && (
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-text-inverse-muted">Linked to {linkedTo}</span>
      )}
    </span>
  );
}

/** The "Show all" disclosure for the whole queue. Hidden when nothing is grouped. */
export function ShowAllToggle({
  showAll,
  collapsedTotal,
  onChange,
}: {
  showAll: boolean;
  collapsedTotal: number;
  onChange: (next: boolean) => void;
}) {
  if (!showAll && collapsedTotal === 0) return null;
  return (
    <button
      type="button"
      onClick={() => onChange(!showAll)}
      aria-pressed={showAll}
      className={cn(
        "h-8 rounded-md border border-white/10 px-2.5 text-[12px] hover:text-white",
        showAll ? "bg-brand-blue/20 text-white" : "text-text-inverse-muted",
      )}
    >
      {showAll ? "Group linked duplicates" : `Show all (${collapsedTotal} grouped)`}
    </button>
  );
}
