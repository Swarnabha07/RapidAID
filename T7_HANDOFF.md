# T7 Handoff - from T6 (process, dedupe, escalation) to T7 (Alerts)

Read `AGENT_IMPLEMENTATION_CONTEXT.md` first (canonical; sections 1, 3, 17, 21 matter most). This file is a short orientation, not a replacement. It replaces `T6_HANDOFF.md` (retired); everything still relevant from it is below or in sections 20-21.

## State
- T1 security, T2 schema, T3 hybrid AI + App Check, T4 intake, T5 responder dashboards are COMPLETE and merged (owner-confirmed). The admin-auth regression fix (`jose` override inside `jwks-rsa`, guarded by `tests/security/admin-auth-load.test.ts`) is merged; keep it.
- **T6 is implemented in `T6_IMPLEMENTATION.patch` and is NOT merged or deployed.** If you start T7, first ask the owner whether T6 was applied and merged; if not, base your work on the supplied source and say so. Never claim T6 is live. T6 owner steps (index deploy, `CRON_SECRET`, cron-job.org job, smoke test) are in context section 21.9.
- Baselines after T6: `tsc` clean; **249 tests** (`tests/ai`, `security`, `schema`, `citizen`, `responder`, `t6`); ESLint **10 errors / 10 warnings** (all pre-existing; do not exceed); `next build` succeeds. The rules emulator was not run (rules unchanged).

## What T6 added (see context section 21)
- `POST /api/system/sweep` (cron secret or responder token; lease/throttle; fail-closed on a missing/short `CRON_SECRET`), `POST /api/reports/[id]/duplicate` (confirm / dismiss / unlink).
- Pure server logic: `lib/server/{geo-time,dedupe,escalation,sweep-lease,sweep-auth,duplicate-review,sweep-runner,sweep-store}.ts`; Admin adapter `sweep-store-admin.ts`; state document `system/sweep` (server-only).
- New report fields (server-managed, optional): `processedAt`, `processingOutcome`, `duplicateLinkedBy`, `duplicateReview`, `linkedReportCount`, `escalationType`. `peopleAffected` is never changed by links.
- UI: grouped queues with Show all, review panel, real Escalation Watch, dashboard backup trigger (`useSweepBackup`).
- New index `(status, escalated, urgency, createdAt ASC)`; `firestore.rules` unchanged.
- Reusable test tooling: `tests/t6/helpers.ts` (`MemoryStore`, fixtures).

## T7 scope (from the roadmap, context section 14)
Alert creation form for responders/admin; citizen alert feed (Firestore listener on unexpired alerts, works from cache); `geoCells` (coarse cells + exact Haversine, radius cap 25 km; reuse `lib/server/geo-time.ts` `haversineKm`); optional FCM; alert writes through `POST /api/alerts`; harden the public `GET /api/alerts` (currently returns `createdBy`/`createdByName`) and the caller-supplied `alertId`/`active`. Make no claim that anyone was notified unless delivery is confirmed. FCM known issues: `requestPushPermission` is never called, no VAPID key in `.env.example`, one `fcmToken` per user, and the service worker pins Firebase 10.13 compat while the app uses 13.3.

## Remaining limitations you inherit
- Automatic escalation/deduplication runs only when cron-job.org and/or an open responder dashboard calls the sweep; it is not real-time; the escalation index must be deployed or the pass reports `escalation_index_missing`.
- Real Firestore transaction concurrency, the deployed index, cron execution and production behaviour were never verified by an agent (tests use an in-memory store).
- Legacy reports without `escalated: false` are not matched by the sweep; reports older than the first 24 h lookback are never deduplicated; only processed reports can be primaries; old linked duplicates can fill escalation pages (flagged `truncated`).
- Queue `limit(100)` follows urgency order, so resolved high-urgency reports can occupy slots (a status-aware index needs an owner-deployed change). Statistics count all loaded reports, duplicates included.
- Unit names are free text; no roster/availability/notifications; nav items, header search and notifications are visibly disabled.
- Firestore's persistent cache is not cleared on sign-out; OSM tiles need a connection (zoom capped at 17; allow `tile.openstreetmap.org` if a CSP is added).
- Open owner items: SOS category routing (D4: SOS stays `medical`/`critical`), Option B provenance, removal of admin-only `/ai-check`, test-account password rotation, the deployment state of rules/indexes/App Check (never inspected by an agent), the hackathon deadline (check Devpost), whether `maxDuration = 60` is allowed on the owner's Vercel plan.
- T8 owns: PWA shell, seed script alignment, remaining README/documentation drift (Leaflet/shadcn/Framer Motion/next-pwa claims), demo checklist.

## Working rules (from the context file)
Plan first and wait for approval (unless the owner has explicitly approved implementation); one consolidated patch per iteration (LF diff, verified with `git apply --check --ignore-whitespace` on a fresh CRLF copy); update `AGENT_IMPLEMENTATION_CONTEXT.md` in every patch; Spark/free tier only; no deploys, commits or Console changes; never claim checks you did not run; never log or return report content from server automation; SOS reports are never deduplicated or merged.
