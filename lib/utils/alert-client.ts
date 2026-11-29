/**
 * T7 - the browser side of alert creation and cancellation (POST /api/alerts and
 * PATCH /api/alerts/[id]) with its dependencies injected, so the behaviour (token refresh on
 * 401, error mapping) is unit-tested without Firebase or a network.
 *
 * Alerts are NEVER written to Firestore from the browser: the server decides and writes. A
 * rejected request ALWAYS throws a ResponderActionError, which `useActionSubmit` already shows.
 */
import { ResponderActionError, networkActionError } from "@/lib/utils/action-errors";
import type { CancelAlertRequest, CreateAlertRequest } from "@/lib/types/alert";

export interface AlertClientDeps {
  /** Returns an ID token, or null when nobody is signed in. `forceRefresh` bypasses the cache. */
  getToken: (forceRefresh: boolean) => Promise<string | null>;
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
}

export type AlertOperation = "publish" | "cancel";

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await res.json();
    return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  } catch {
    return null; // not JSON
  }
}

function serverMessage(data: Record<string, unknown> | null): string {
  const e = data?.error;
  return typeof e === "string" ? e.replace(/^Forbidden:\s*/i, "").trim() : "";
}

/** Maps a failed response to a message a responder can act on. Never claims more than is known. */
export function alertErrorFromResponse(
  status: number,
  detail: string,
  operation: AlertOperation,
): ResponderActionError {
  if (status === 401) {
    return new ResponderActionError(
      "auth",
      "Your session has expired or was revoked. Sign in again, then retry.",
      status,
    );
  }
  if (status === 403) {
    return new ResponderActionError(
      "forbidden",
      detail ? `Not allowed: ${detail}` : "Only signed-in responders can publish or cancel alerts.",
      status,
    );
  }
  if (status === 404) {
    return new ResponderActionError("not-found", "This alert no longer exists or has already expired.", status);
  }
  if (status === 400 || status === 413) {
    return new ResponderActionError(
      "invalid",
      detail ? `The server rejected this request: ${detail}` : "The server rejected this request.",
      status,
    );
  }
  const what = operation === "publish" ? "published" : "cancelled";
  return new ResponderActionError(
    "server",
    `The server could not confirm that the alert was ${what}. Check the alert list before trying again.`,
    status,
  );
}

async function sendWithRetry(
  url: string,
  method: "POST" | "PATCH",
  payload: unknown,
  operation: AlertOperation,
  deps: AlertClientDeps,
): Promise<Response> {
  const send = async (forceRefresh: boolean): Promise<Response> => {
    const token = await deps.getToken(forceRefresh);
    if (!token) {
      throw new ResponderActionError("auth", "You must be signed in as a responder to publish or cancel alerts.");
    }
    try {
      return await deps.fetchImpl(url, {
        method,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err instanceof ResponderActionError) throw err;
      throw networkActionError();
    }
  };

  let res = await send(false);
  // An expired cached token is the usual 401: refresh once and retry. A retried publish is safe
  // because the request carries a requestId (the server returns the existing alert), and a
  // retried cancel is idempotent.
  if (res.status === 401) res = await send(true);
  if (!res.ok) {
    throw alertErrorFromResponse(res.status, serverMessage(await readJson(res)), operation);
  }
  return res;
}

export async function performCreateAlert(
  body: CreateAlertRequest,
  deps: AlertClientDeps,
): Promise<{ alertId: string | null; duplicate: boolean }> {
  const res = await sendWithRetry("/api/alerts", "POST", body, "publish", deps);
  const data = await readJson(res);
  return {
    alertId: typeof data?.alertId === "string" ? data.alertId : null,
    duplicate: data?.duplicate === true,
  };
}

export async function performCancelAlert(
  alertId: string,
  body: CancelAlertRequest,
  deps: AlertClientDeps,
): Promise<{ alreadyCancelled: boolean }> {
  const res = await sendWithRetry(`/api/alerts/${encodeURIComponent(alertId)}`, "PATCH", body, "cancel", deps);
  const data = await readJson(res);
  return { alreadyCancelled: data?.alreadyCancelled === true };
}

/**
 * Idempotency key for one publish attempt: 8-64 characters of [A-Za-z0-9_-]. A retry of the SAME
 * attempt reuses it, so the server returns the existing alert instead of creating another.
 */
export function generateRequestId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  const rand = () => Math.random().toString(36).slice(2, 10);
  return `r-${Date.now().toString(36)}-${rand()}${rand()}`;
}
