/**
 * T6 - authentication of POST /api/system/sweep. Pure (node:crypto only).
 *
 *  - cron-job.org (or any scheduler) sends `Authorization: Bearer <CRON_SECRET>`;
 *  - a signed-in responder's Firebase ID token is the dashboard backup path (verified by the
 *    route with the existing responder check, never here);
 *  - a missing, blank or short (< 32 characters) CRON_SECRET FAILS CLOSED for everyone: the
 *    route is not configured, so nothing runs.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { SWEEP_POLICY } from "@/lib/constants/report";

export type CronSecretStatus = "ok" | "missing" | "too_short";

export function cronSecretStatus(secret: string | null | undefined): CronSecretStatus {
  const s = (secret ?? "").trim();
  if (s.length === 0) return "missing";
  if (s.length < SWEEP_POLICY.minSecretLength) return "too_short";
  return "ok";
}

/** Constant-time comparison (both sides are hashed first, so lengths never leak). */
export function secretsMatch(provided: string, expected: string): boolean {
  const a = createHash("sha256").update(provided, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

export function bearerFrom(authorizationHeader: string | null | undefined): string | null {
  if (!authorizationHeader || !authorizationHeader.startsWith("Bearer ")) return null;
  const token = authorizationHeader.substring(7).trim();
  return token.length > 0 ? token : null;
}

/** A Firebase ID token is a three-part JWT; anything else is not worth sending to Firebase. */
export function looksLikeJwt(token: string): boolean {
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);
}

export type SweepAuthDecision =
  | { kind: "not_configured"; detail: CronSecretStatus }
  | { kind: "unauthorized" }
  | { kind: "cron" }
  | { kind: "responder_token"; token: string };

export function decideSweepAuth(
  authorizationHeader: string | null | undefined,
  cronSecret: string | null | undefined,
): SweepAuthDecision {
  const status = cronSecretStatus(cronSecret);
  if (status !== "ok") return { kind: "not_configured", detail: status };
  const token = bearerFrom(authorizationHeader);
  if (!token) return { kind: "unauthorized" };
  if (secretsMatch(token, (cronSecret as string).trim())) return { kind: "cron" };
  if (looksLikeJwt(token)) return { kind: "responder_token", token };
  return { kind: "unauthorized" };
}
