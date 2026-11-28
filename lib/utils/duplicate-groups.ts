/**
 * T6 - grouping of CONFIRMED duplicates in the responder queues. Pure and unit-tested.
 *
 * A linked duplicate is collapsed under its primary ONLY when that is safe. Everything else stays
 * a normal, visible row. Never collapsed:
 *  - SOS reports (as the duplicate or as the primary);
 *  - a duplicate whose primary is not in the displayed list (not loaded, filtered out, truncated);
 *  - a duplicate whose primary is resolved, or is itself a duplicate (no chains, no cycles);
 *  - a duplicate a responder has already acted on (acknowledged / assigned / resolved);
 *  - reports that only need review (they are not linked, so they are ordinary rows).
 * "Show all" (the caller) simply skips grouping.
 */

export interface GroupableItem {
  id: string;
  isSOS: boolean;
  isDuplicateOf: string | null;
  awaitingAcknowledgement: boolean;
  /** Display status; "Resolved" is final. */
  status: string;
  linkedCount: number;
}

export interface QueueGroup<T> {
  /** The visible row. */
  item: T;
  /** Duplicates collapsed under it (empty for an ordinary row). */
  linked: T[];
}

export function canCollapseUnder<T extends GroupableItem>(child: T, primary: T | undefined): boolean {
  if (!primary) return false;
  if (!child.isDuplicateOf || child.isDuplicateOf !== primary.id || child.id === primary.id) return false;
  if (child.isSOS || primary.isSOS) return false;
  if (primary.isDuplicateOf) return false; // the primary is itself a duplicate: no chains
  if (primary.status === "Resolved") return false;
  if (child.status === "Resolved" || !child.awaitingAcknowledgement) return false;
  return true;
}

export function groupQueue<T extends GroupableItem>(items: readonly T[]): QueueGroup<T>[] {
  const byId = new Map<string, T>();
  for (const item of items) byId.set(item.id, item);

  const collapsedUnder = new Map<string, T[]>();
  const collapsedIds = new Set<string>();
  for (const item of items) {
    if (!item.isDuplicateOf) continue;
    const primary = byId.get(item.isDuplicateOf);
    if (!canCollapseUnder(item, primary)) continue;
    collapsedIds.add(item.id);
    const list = collapsedUnder.get(item.isDuplicateOf) ?? [];
    list.push(item);
    collapsedUnder.set(item.isDuplicateOf, list);
  }

  const groups: QueueGroup<T>[] = [];
  for (const item of items) {
    if (collapsedIds.has(item.id)) continue;
    groups.push({ item, linked: collapsedUnder.get(item.id) ?? [] });
  }
  return groups;
}

/** Number of reports hidden by grouping (always <= loaded duplicates; never includes SOS). */
export function collapsedCount<T>(groups: readonly QueueGroup<T>[]): number {
  return groups.reduce((n, g) => n + g.linked.length, 0);
}

/** "2 linked reports" / "3 linked reports (5 in total, 2 not loaded)". */
export function linkedLabel(loaded: number, stored: number): string {
  const base = `${loaded} linked report${loaded === 1 ? "" : "s"}`;
  return stored > loaded ? `${base} (${stored} in total, ${stored - loaded} not loaded)` : base;
}

export interface QueueRowModel<T> {
  item: T;
  /** A collapsed duplicate displayed under its (expanded) primary. */
  child: boolean;
  /** Duplicates collapsed under this row (0 for children and ordinary rows). */
  linkedLoaded: number;
  expanded: boolean;
}

/**
 * Rows to render. `showAll` skips grouping entirely (every loaded report is a top-level row).
 * A group is expanded when the user opened it or when the selected report is one of its
 * duplicates (so a selection made on the map is never hidden).
 */
export function buildRows<T extends GroupableItem>(
  items: readonly T[],
  opts: { showAll: boolean; expandedIds: ReadonlySet<string>; selectedId: string | null },
): { rows: QueueRowModel<T>[]; collapsedTotal: number } {
  if (opts.showAll) {
    return {
      rows: items.map((item) => ({ item, child: false, linkedLoaded: 0, expanded: false })),
      collapsedTotal: 0,
    };
  }
  const groups = groupQueue(items);
  const rows: QueueRowModel<T>[] = [];
  for (const g of groups) {
    const expanded =
      g.linked.length > 0 &&
      (opts.expandedIds.has(g.item.id) || g.linked.some((l) => l.id === opts.selectedId));
    rows.push({ item: g.item, child: false, linkedLoaded: g.linked.length, expanded });
    if (expanded) for (const l of g.linked) rows.push({ item: l, child: true, linkedLoaded: 0, expanded: false });
  }
  return { rows, collapsedTotal: collapsedCount(groups) };
}
