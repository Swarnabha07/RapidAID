/**
 * T6 - browser side of a duplicate review (POST /api/reports/[id]/duplicate). The server decides:
 * the body only names the action and, for an ambiguous confirm, one of the candidates the SERVER
 * suggested. Dependencies injected so the behaviour is unit-tested without Firebase or a network.
 */
import {
  actionErrorFromResponse,
  networkActionError,
  notSignedInActionError,
  ResponderActionError,
} from "@/lib/utils/action-errors";
import type { ReportActionDeps } from "@/lib/utils/report-action-client";

export type ReviewPayload =
  | { action: "confirm"; primaryId?: string }
  | { action: "dismiss" }
  | { action: "unlink" };

export const confirmDuplicatePayload = (primaryId?: string): ReviewPayload =>
  primaryId ? { action: "confirm", primaryId } : { action: "confirm" };
export const dismissDuplicatePayload = (): ReviewPayload => ({ action: "dismiss" });
export const unlinkDuplicatePayload = (): ReviewPayload => ({ action: "unlink" });

async function serverMessage(res: Response): Promise<string | null> {
  try {
    const data: unknown = await res.json();
    if (data && typeof data === "object" && "error" in data) {
      const e = (data as { error?: unknown }).error;
      return typeof e === "string" ? e : null;
    }
  } catch {
    /* not JSON */
  }
  return null;
}

export async function performDuplicateReview(
  reportId: string,
  payload: ReviewPayload,
  deps: ReportActionDeps,
): Promise<void> {
  const send = async (force: boolean): Promise<Response> => {
    const token = await deps.getToken(force);
    if (!token) throw notSignedInActionError();
    try {
      return await deps.fetchImpl(`/api/reports/${encodeURIComponent(reportId)}/duplicate`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      if (err instanceof ResponderActionError) throw err;
      throw networkActionError();
    }
  };
  let res = await send(false);
  if (res.status === 401) res = await send(true);
  if (res.ok) return;
  throw actionErrorFromResponse(res.status, await serverMessage(res));
}
