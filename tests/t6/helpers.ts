/** Test helpers for T6: report fixtures and an in-memory SweepStore (no Firestore, no emulator). */
import { toMillis } from "@/lib/server/geo-time";
import {
  isFieldOp,
  type Page,
  type PageCursor,
  type Patch,
  type ReportData,
  type StoreTx,
  type StoredReport,
  type SweepState,
  type SweepStore,
} from "@/lib/server/sweep-store";

export const NOW = Date.UTC(2026, 10, 28, 12, 0, 0);
export const MIN = 60_000;

export function report(over: Record<string, unknown> = {}): ReportData {
  return {
    reportId: "x",
    userId: "u1",
    category: "medical",
    urgency: "high",
    urgencyWeight: 2,
    description: "private text must never leave the server",
    isSOS: false,
    location: { lat: 22.5726, lng: 88.3639, address: "secret address" },
    status: "received",
    assignedDashboard: "medical",
    isDuplicateOf: null,
    escalated: false,
    escalatedAt: null,
    createdAt: NOW - 5 * MIN,
    processedAt: null,
    peopleAffected: 3,
    activityTrail: [],
    ...over,
  };
}

/** A processed (eligible-primary) report. */
export function processed(over: Record<string, unknown> = {}): ReportData {
  return report({ processedAt: NOW - 60 * MIN, processingOutcome: "no_match", ...over });
}

/** Point `meters` north of the base location. */
export function offsetNorth(meters: number): { lat: number; lng: number } {
  return { lat: 22.5726 + meters / 111_195, lng: 88.3639 };
}

export class MemoryStore implements SweepStore {
  docs = new Map<string, ReportData>();
  logs = new Map<string, Record<string, unknown>>();
  state: SweepState | null = null;
  clock = NOW;
  failEscalationQuery: unknown = null;
  failDedupeQuery: unknown = null;
  failUpdateFor: string | null = null;
  txCount = 0;
  private chain: Promise<unknown> = Promise.resolve();

  add(id: string, data: ReportData): this {
    this.docs.set(id, { ...data });
    return this;
  }
  get(id: string): ReportData {
    return this.docs.get(id) as ReportData;
  }

  private applyPatch(id: string, patch: Patch): void {
    const doc = this.docs.get(id);
    if (!doc) throw new Error(`no such document ${id}`);
    for (const [k, v] of Object.entries(patch)) {
      if (isFieldOp(v)) {
        if (v.__op === "serverTimestamp") doc[k] = this.clock;
        else if (v.__op === "increment") doc[k] = (typeof doc[k] === "number" ? (doc[k] as number) : 0) + v.by;
        else doc[k] = [...(Array.isArray(doc[k]) ? (doc[k] as unknown[]) : []), ...v.values];
      } else doc[k] = v;
    }
  }

  runTransaction<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T> {
    // Transactions are serialised (like conflicting Firestore transactions that retry).
    const run = async (): Promise<T> => {
      this.txCount += 1;
      const updates: Array<[string, Patch]> = [];
      const logs: Array<[string, Record<string, unknown>]> = [];
      let state: Partial<SweepState> | null = null;
      let wrote = false;
      const tx: StoreTx = {
        getReport: async (id) => {
          if (wrote) throw new Error("reads must precede writes");
          const d = this.docs.get(id);
          return d ? structuredClone(d) : null;
        },
        updateReport: (id, patch) => {
          wrote = true;
          if (this.failUpdateFor === id) throw new Error("injected failure");
          updates.push([id, patch]);
        },
        createEscalationLog: (id, entry) => {
          wrote = true;
          logs.push([id, entry]);
        },
        getSweepState: async () => (this.state ? { ...this.state } : null),
        setSweepState: (patch) => {
          wrote = true;
          state = { ...(state ?? {}), ...patch };
        },
      };
      const result = await fn(tx);
      for (const [id] of logs) if (this.logs.has(id)) throw new Error("ALREADY_EXISTS");
      for (const [id, p] of updates) this.applyPatch(id, p);
      for (const [id, e] of logs) this.logs.set(id, { ...e, triggeredAt: this.clock });
      if (state) this.state = { ...(this.state ?? {}), ...(state as Partial<SweepState>) };
      return result;
    };
    const next = this.chain.then(run, run);
    this.chain = next.catch(() => undefined);
    return next;
  }

  private page(records: StoredReport[], cursor: PageCursor | null, size: number): Page {
    const key = (r: StoredReport) => [toMillis(r.data.createdAt) as number, r.id] as const;
    let list = records.sort((a, b) => key(a)[0] - key(b)[0] || (key(a)[1] < key(b)[1] ? -1 : 1));
    if (cursor) {
      list = list.filter((r) => {
        const [ms, id] = key(r);
        return ms > cursor.createdAtMs || (ms === cursor.createdAtMs && id > cursor.id);
      });
    }
    const slice = list.slice(0, size);
    const last = slice[slice.length - 1];
    return {
      records: slice.map((r) => ({ id: r.id, data: structuredClone(r.data) })),
      nextCursor: last ? { createdAtMs: key(last)[0], id: last.id } : null,
      hasMore: slice.length >= size,
    };
  }

  async queryCreatedAfter(fromMs: number, cursor: PageCursor | null, pageSize: number): Promise<Page> {
    const all = [...this.docs].map(([id, data]) => ({ id, data }));
    return this.page(
      all.filter((r) => {
        const ms = toMillis(r.data.createdAt);
        return ms !== null && ms > fromMs;
      }),
      cursor,
      pageSize,
    );
  }

  async queryDedupeCandidates(category: string, fromMs: number, toMs: number, limit: number) {
    if (this.failDedupeQuery) throw this.failDedupeQuery;
    return [...this.docs]
      .map(([id, data]) => ({ id, data }))
      .filter((r) => {
        const ms = toMillis(r.data.createdAt);
        return r.data.category === category && ms !== null && ms >= fromMs && ms <= toMs;
      })
      .sort((a, b) => (toMillis(b.data.createdAt) as number) - (toMillis(a.data.createdAt) as number))
      .slice(0, limit)
      .map((r) => ({ id: r.id, data: structuredClone(r.data) }));
  }

  async queryEscalationDue(urgency: "critical" | "high", beforeMs: number, pageSize: number, cursor: PageCursor | null) {
    if (this.failEscalationQuery) throw this.failEscalationQuery;
    const all = [...this.docs].map(([id, data]) => ({ id, data }));
    return this.page(
      all.filter((r) => {
        const ms = toMillis(r.data.createdAt);
        return (
          r.data.status === "received" &&
          r.data.escalated === false &&
          r.data.urgency === urgency &&
          ms !== null &&
          ms <= beforeMs
        );
      }),
      cursor,
      pageSize,
    );
  }
}

let counter = 0;
export const newId = () => `id_${++counter}`;
