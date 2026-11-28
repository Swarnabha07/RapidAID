import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { verifyResponderAuth } from "@/lib/firebase/server-auth";
import { decideSweepAuth } from "@/lib/server/sweep-auth";
import { runSweep, type SweepTrigger } from "@/lib/server/sweep-runner";
import { createAdminSweepStore } from "@/lib/server/sweep-store-admin";

/** Upper bound for one run on the host; the runner also stops starting work after ~40 s. */
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };

function errorBody(error: string, status: number): NextResponse {
  return NextResponse.json({ ok: false, error }, { status, headers: NO_STORE });
}

/**
 * POST /api/system/sweep
 *
 * Runs one sweep: duplicate processing of newly arrived reports, then automatic escalation of
 * unacknowledged critical/high reports (ESCALATION_POLICY). POST only: it modifies data.
 *
 * Authentication (either):
 *   - `Authorization: Bearer <CRON_SECRET>` from the external scheduler (cron-job.org). The secret
 *     lives only in the server environment, is compared in constant time, and a missing or
 *     shorter-than-32-character secret makes the whole route fail closed (503).
 *   - a signed-in responder's Firebase ID token (the dashboard backup trigger).
 *
 * A lease + throttle in `system/sweep` prevents overlapping or excessive runs. The response holds
 * counts and error codes only: never report text, names or locations. Any unexpected failure
 * answers 500 so the scheduler shows the run as failed.
 */
export async function POST(req: NextRequest) {
  const decision = decideSweepAuth(req.headers.get("authorization"), process.env.CRON_SECRET);

  let trigger: SweepTrigger;
  switch (decision.kind) {
    case "not_configured":
      console.error(`Sweep disabled: CRON_SECRET is ${decision.detail === "missing" ? "not set" : "too short"}.`);
      return errorBody("The sweep is not configured on the server.", 503);
    case "unauthorized":
      return errorBody("Unauthorized.", 401);
    case "cron":
      trigger = "cron";
      break;
    case "responder_token": {
      const auth = await verifyResponderAuth(req);
      if (!auth.success) return auth.response;
      trigger = "responder";
      break;
    }
  }

  try {
    const result = await runSweep(
      { store: createAdminSweepStore(adminDb), now: () => new Date(), newId: randomUUID },
      trigger,
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 500, headers: NO_STORE });
  } catch (err) {
    const code = typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "unknown";
    console.error("Sweep failed before it could run. code:", code);
    return NextResponse.json(
      { ok: false, ran: false, trigger, errors: ["sweep_failed"] },
      { status: 500, headers: NO_STORE },
    );
  }
}
