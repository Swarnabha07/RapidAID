import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/config";
import { ALERT_COLLECTION, ALERT_LIST_LIMIT } from "@/lib/constants/alert";
import type { AlertView, CancelAlertRequest, CreateAlertRequest, LegacyAlertRead } from "@/lib/types/alert";
import { performCancelAlert, performCreateAlert, type AlertClientDeps } from "@/lib/utils/alert-client";
import { mapAlertDoc, type AlertsMeta } from "@/lib/utils/alert-view";

/**
 * T7 client data layer for alerts.
 *
 * READ: a Firestore listener on `alerts` (rules: any signed-in user may read).
 * WRITE: never from the browser. Publishing and cancelling go through the server API
 * (`/api/alerts`), which verifies the responder, builds the documents and writes the private
 * audit record. This module deliberately imports no write function from Firestore.
 */

export type AlertsCallback = (alerts: AlertView[], meta: AlertsMeta) => void;
export type AlertsErrorCallback = (error: { code?: string; message: string }) => void;

/**
 * Listens to alerts that have not expired: `expiresAt > now`, `orderBy(expiresAt, asc)`,
 * `limit(50)` (served by the existing single-field index). `includeMetadataChanges` lets the UI
 * tell cached data from server-confirmed data (`meta.fromCache`). Cancelled alerts are dropped
 * here; expired ones are dropped by the clock in the view layer while the page stays open.
 * Cached data is only what this device received earlier: an offline device cannot get new alerts.
 */
export function subscribeToActiveAlerts(
  callback: AlertsCallback,
  onError?: AlertsErrorCallback,
): Unsubscribe {
  const q = query(
    collection(db, ALERT_COLLECTION),
    where("expiresAt", ">", Timestamp.now()),
    orderBy("expiresAt", "asc"),
    limit(ALERT_LIST_LIMIT),
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const alerts: AlertView[] = [];
      let skipped = 0;
      for (const docSnap of snapshot.docs) {
        const mapped = mapAlertDoc(docSnap.id, docSnap.data() as LegacyAlertRead);
        if (mapped.kind === "ok") alerts.push(mapped.alert);
        else if (mapped.kind === "invalid") skipped += 1;
      }
      callback(alerts, {
        fromCache: snapshot.metadata.fromCache,
        truncated: snapshot.size >= ALERT_LIST_LIMIT,
        skipped,
      });
    },
    (err) => {
      console.warn("Alert listener failed:", err.code);
      if (onError) onError({ code: err.code, message: err.message });
    },
  );
}

const authDeps: AlertClientDeps = {
  getToken: async (forceRefresh) => {
    const currentUser = auth.currentUser;
    return currentUser ? currentUser.getIdToken(forceRefresh) : null;
  },
  fetchImpl: (input, init) => fetch(input, init),
};

/** Publishes an alert through the server. Resolves only when the server accepted it. */
export function createAlert(body: CreateAlertRequest): Promise<{ alertId: string | null; duplicate: boolean }> {
  return performCreateAlert(body, authDeps);
}

/** Cancels an alert through the server. Resolves only when the server accepted it. */
export function cancelAlert(alertId: string, body: CancelAlertRequest): Promise<{ alreadyCancelled: boolean }> {
  return performCancelAlert(alertId, body, authDeps);
}
