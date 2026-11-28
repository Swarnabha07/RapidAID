/**
 * T6 - the production SweepStore: a thin adapter over the Firebase Admin SDK (server only).
 * All logic lives in the pure modules; this file only translates reads, queries and patches.
 *
 * `system/sweep` (lease, throttle, watermark) is a server-only document: firestore.rules denies
 * every client access to collections it does not list, so no rules change is needed.
 */
import {
  FieldPath,
  FieldValue,
  Timestamp,
  type DocumentData,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
  type Transaction,
} from "firebase-admin/firestore";
import { toMillis } from "@/lib/server/geo-time";
import {
  isFieldOp,
  type Page,
  type PageCursor,
  type Patch,
  type StoreTx,
  type StoredReport,
  type SweepState,
  type SweepStore,
} from "@/lib/server/sweep-store";

export const SWEEP_STATE_PATH = { collection: "system", doc: "sweep" } as const;

/** Translates a Patch (plain values + FieldOp sentinels) into Admin SDK update data. */
export function toAdminUpdate(patch: Patch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (isFieldOp(value)) {
      if (value.__op === "serverTimestamp") out[key] = FieldValue.serverTimestamp();
      else if (value.__op === "increment") out[key] = FieldValue.increment(value.by);
      else out[key] = FieldValue.arrayUnion(...value.values);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function toStored(snap: QueryDocumentSnapshot<DocumentData>): StoredReport {
  return { id: snap.id, data: snap.data() };
}

function toPage(docs: QueryDocumentSnapshot<DocumentData>[], pageSize: number): Page {
  const records = docs.map(toStored);
  const last = records[records.length - 1];
  const lastMs = last ? toMillis(last.data.createdAt) : null;
  return {
    records,
    nextCursor: last && lastMs !== null ? { createdAtMs: lastMs, id: last.id } : null,
    hasMore: docs.length >= pageSize,
  };
}

function ordered(q: Query, cursor: PageCursor | null): Query {
  const base = q.orderBy("createdAt", "asc").orderBy(FieldPath.documentId(), "asc");
  return cursor ? base.startAfter(Timestamp.fromMillis(cursor.createdAtMs), cursor.id) : base;
}

export function createAdminSweepStore(db: Firestore): SweepStore {
  const reports = db.collection("reports");
  const stateRef = db.collection(SWEEP_STATE_PATH.collection).doc(SWEEP_STATE_PATH.doc);

  return {
    async runTransaction<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T> {
      return db.runTransaction(async (t: Transaction) => {
        const tx: StoreTx = {
          async getReport(id) {
            const snap = await t.get(reports.doc(id));
            return snap.exists ? (snap.data() as Record<string, unknown>) : null;
          },
          updateReport(id, patch) {
            t.update(reports.doc(id), toAdminUpdate(patch));
          },
          createEscalationLog(logId, entry) {
            t.create(db.collection("escalationLog").doc(logId), entry);
          },
          async getSweepState() {
            const snap = await t.get(stateRef);
            return snap.exists ? (snap.data() as SweepState) : null;
          },
          setSweepState(patch) {
            t.set(stateRef, patch, { merge: true });
          },
        };
        return fn(tx);
      });
    },

    async queryCreatedAfter(fromMs, cursor, pageSize) {
      const q = ordered(reports.where("createdAt", ">", Timestamp.fromMillis(fromMs)), cursor).limit(pageSize);
      return toPage((await q.get()).docs, pageSize);
    },

    async queryDedupeCandidates(category, fromMs, toMs, limit) {
      // Uses the (category ASC, createdAt DESC) index.
      const snap = await reports
        .where("category", "==", category)
        .where("createdAt", ">=", Timestamp.fromMillis(fromMs))
        .where("createdAt", "<=", Timestamp.fromMillis(toMs))
        .orderBy("createdAt", "desc")
        .limit(limit)
        .get();
      return snap.docs.map(toStored);
    },

    async queryEscalationDue(urgency, beforeMs, pageSize, cursor) {
      // Uses the (status, escalated, urgency, createdAt) index. No fallback: if it is missing the
      // query throws FAILED_PRECONDITION and the sweep reports escalation_index_missing.
      const base = reports
        .where("status", "==", "received")
        .where("escalated", "==", false)
        .where("urgency", "==", urgency)
        .where("createdAt", "<=", Timestamp.fromMillis(beforeMs));
      return toPage((await ordered(base, cursor).limit(pageSize).get()).docs, pageSize);
    },
  };
}
