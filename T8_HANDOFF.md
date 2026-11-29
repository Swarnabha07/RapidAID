# T8 Handoff - from T7 (public alerts) to T8 (offline shell, seed/docs alignment, demo)

Read `AGENT_IMPLEMENTATION_CONTEXT.md` first (canonical; sections 1, 3, 17, 21 and 22 matter most). This file is a short, practical orientation, not a replacement. It replaces `T7_HANDOFF.md` (retired).

## State
- T1-T6 are COMPLETED and merged. **T6 is merged into `main`, deployed, and its production cron sweep was verified (owner-confirmed).**
- **T7 (public alerts: M1-M4 and M6) is implemented in `T7_IMPLEMENTATION.patch` and is NOT merged or deployed.** Never claim it is live. If you start T8, ask the owner whether the T7 patch was applied and merged; if not, base your work on the supplied source and say so.
- **FCM / push notifications (M5) were explicitly EXCLUDED from T7 and are NOT implemented.** There is no push, no FCM sending, no VAPID variable, no `pushSubscriptions` collection or route, no new or changed service worker, and `lib/firebase/messaging.ts`, `lib/firebase/config.ts` and `public/firebase-messaging-sw.js` are byte-for-byte what they were. A hand-written service worker with its own scope, and `pushSubscriptions`, are FUTURE decisions only.

## What T7 added (context section 22 has the detail)
**Added:** `lib/constants/alert.ts`; `lib/utils/{geo,alert-geo,alert-client,alert-view}.ts`; `lib/validation/alert.ts`; `lib/server/{alert-plan,alert-public,alert-store-admin}.ts`; `app/api/alerts/[id]/route.ts`; `lib/firebase/alerts.ts`; `lib/hooks/{use-active-alerts,use-alert-clock}.ts`; `components/alerts/alert-card.tsx`; `components/citizen/{alert-feed,alert-bell}.tsx`; `components/responder/{alert-panel,create-alert-dialog}.tsx`; `tests/t7/{helpers.ts,validation,geo,plan,projection,client,guards}.test.ts`; this file.
**Modified:** `app/api/alerts/route.ts` (rewritten), `lib/server/geo-time.ts` (re-exports the moved helpers), `lib/types/alert.ts`, `components/citizen/citizen-header.tsx`, `app/(user)/home/page.tsx`, `components/dashboard/{dashboard-header,medical-dashboard}.tsx`, `components/rescue/{rescue-header,rescue-dashboard}.tsx`, `README.md`, `documentation.md`, `AGENT_IMPLEMENTATION_CONTEXT.md`.
**Deleted:** `T7_HANDOFF.md`. **Unchanged on purpose:** `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `package.json`, `package-lock.json`, `.env.example`, `lib/firebase/{messaging,config}.ts`, `public/firebase-messaging-sw.js`.

## Architecture and data flow
Responder dialog -> `lib/utils/alert-client.ts` (token, one refresh on 401) -> `POST /api/alerts` -> `verifyResponderAuth` -> shared validator -> `planCreateAlert` (role label, id, server timestamps, `geoCells`) -> one atomic batch: `alerts/{id}` (public) + `alertAudit/{id}` (private). Cancel: `PATCH /api/alerts/[id]` `{action:"cancel", reason?}` -> transaction (public `active:false`; actor in `alertAudit`; idempotent). Readers: Firestore listener `expiresAt > now`, `orderBy(expiresAt asc)`, `limit(50)` with `includeMetadataChanges`; expiry is re-applied on a 15 s clock while the page is open. `GET /api/alerts` is public, allowlisted, cached 30 s. Browsers never write alerts.

## Firestore data model
- `alerts/{alertId}` (read: any signed-in user; write: server only): `alertId, title, message, severity, area, coordinates|null, radiusKm|null, geoCells[], active, issuedBy, createdAt, expiresAt`. No creator UID/name.
- `alertAudit/{alertId}` (server only; default deny, no rule): `createdByUid, createdByName, createdByRole, requestId|null, createdAt, cancelledAt?, cancelledByUid?, cancelledByName?, cancelledByRole?, cancelReason?`.

## API behaviour and rules
Any responder (medical, rescue, admin) may publish any severity (critical included) and cancel any alert; the role comes only from the verified token claim. Limits: title 3-120, message 3-1000, area 0-120, plain text (control characters rejected), body 8 KB, duration 15 min - 7 days (default 24 h), radius 0.1-25 km, coordinates and radius together or neither, at most 64 cells and no pole. Unapproved fields are ignored. Errors are generic; nothing logs alert content. No edit endpoint. Missing and expired alerts -> 404; repeated cancel -> 200 `alreadyCancelled:true`.

## Tests and exact commands (executed by the previous agent, scratch Linux copy, LF, `npm ci`)
```
npx tsc --noEmit                                   # clean
FILES=$(find tests -name '*.test.ts' | sort); npx --yes tsx --test $FILES    # 355 tests, 355 pass (249 existing + 106 in tests/t7)
npx eslint .                                       # 6 errors / 10 warnings (all pre-existing; T7 removed 4 old `any` errors; none in T7 files)
npm run build                                      # succeeds with placeholder NEXT_PUBLIC_FIREBASE_* values
git diff --check
git apply --check --ignore-whitespace RAPIDAID_T7_IMPLEMENTATION.patch   # on a fresh CRLF copy of the original
```
Note: `tsx --test` needs file paths, not directories. Do not use `pkill -f` patterns that can match your own shell. `tests/t7/guards.test.ts` hash-pins `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `public/firebase-messaging-sw.js`, `lib/firebase/messaging.ts`, `lib/firebase/config.ts`, `package.json`, `package-lock.json`, `.firebaserc` and asserts that `public/` holds no other script and `app/api` holds no push route. **T8 will legitimately change the service worker and possibly `package.json`/`next.config.ts`: update those pins in the same patch and say why.**

## Deployment requirements for T7 (owner)
None beyond applying the patch, merging and redeploying Vercel: no env var, dependency, index or rule change. Suggested smoke test is in context section 22.10.

## Known limitations and unverified items
- No live Firebase was available: batch and transaction behaviour, the real `expiresAt` query, rules emulator, authenticated POST/PATCH, browser, real-device, offline-in-browser, Vercel and deployment checks were NOT performed.
- No push: only people with the app open and online (or with earlier-cached alerts) see an alert; cached alerts may be stale (they are labelled). `limit(50)` by `expiresAt` can omit alerts when more than 50 are unexpired (cancelled ones count until expiry). Alerts without `expiresAt` (legacy) are never matched by either query. No rate limiting, edit, map picker or audit viewer.
- `scripts/seed-firestore.mjs` still seeds legacy-shaped alerts (`createdBy` as a string; no `issuedBy`/`geoCells`); they display via the tolerant projection but are not canonical.
- Cache Components is enabled: route handlers must not export `dynamic`; client code must not call `Date.now()` during render (T7 added `use-alert-clock.ts` after the first build failed on this).
- Test-account passwords were NOT touched (D10); open owner items from earlier handoffs remain (rotation, deployed rules/indexes/App Check state, hackathon deadline, `maxDuration = 60` on the owner's plan).

## Remaining work and recommended T8 starting point
T8 owns: minimal PWA shell (manifest + service worker; cache only safe static assets, never `/api/*`, auth or user data), seed script alignment to the canonical schemas (reports AND alerts), README/documentation drift (Leaflet/shadcn/Framer Motion/next-pwa/Remote Config claims), demo checklist, desktop-Chrome end-to-end run. Start by: (1) confirming with the owner that T7 is merged; (2) deciding how the new T8 service worker coexists with `public/firebase-messaging-sw.js` (it is registered only by the unused `requestPushPermissionAndSaveToken`; the app never calls it) without implementing push; (3) updating the guard pins; (4) aligning the seed script. Alert freshness offline comes from Firestore's persistent cache, NOT from a service worker: do not cache `/api/alerts` responses in the shell in a way that could present stale alerts as current, and keep the honest cached/offline wording.

## Interaction with future FCM/push work (not part of T8 unless the owner asks)
Needs its own plan: permission UX, VAPID key, `pushSubscriptions` (or equivalent, multiple tokens per user), service-worker scope separate from the T8 shell, recipient selection using `geoCells` + `isWithinAlert`, honest delivery wording (never "delivered" without confirmation), updating the existing 10.13-compat worker.

## Working rules (from the context file)
Plan first and wait for approval (unless implementation is explicitly approved); one consolidated patch per iteration (LF diff, verified with `git apply --check --ignore-whitespace` on a fresh CRLF copy); update `AGENT_IMPLEMENTATION_CONTEXT.md` in every patch; Spark/free tier only; no deploys, commits or Console changes; never claim checks you did not run; never log or return report or alert content from server code; SOS reports are never deduplicated or merged.
