# Post-T8 handoff (offline shell, seed/docs alignment, demo checklist)

Read `AGENT_IMPLEMENTATION_CONTEXT.md` first (sections 1, 3, 17, 22 and 23 matter most). This file is a short, practical orientation, not a replacement. It replaces `T8_HANDOFF.md` (retired).

## State
- T1 to T7 are COMPLETED, merged and deployed. T6's production cron sweep was verified. T7 was merged through PR #10, deployed and production-tested by the owner (owner-confirmed; the agent cannot see production).
- After T7 the owner added: the Leaflet map on the landing page (fictional Kolkata markers, OpenStreetMap tiles), new favicon and logo, `leaflet` and `@types/leaflet` in `package.json`, and a branding-only change to `public/firebase-messaging-sw.js`. Baseline for T8 was commit `49c5bbb` (`feat: update landing page and application branding`).
- **T8 is completed and merged** through PR #11 (merge commit `08840e1`). **Production deployment and verification are unconfirmed; do not claim it is live.** *(Updated 2026-12-30; this file originally described T8 as awaiting merge.)*
- **FCM / push notifications are NOT implemented.** No push, no FCM sending, no VAPID variable, no `pushSubscriptions`, no push route.

## What T8 added
**Added:** `public/sw.js`, `public/offline.html`, `public/manifest.webmanifest`, `public/icons/{icon-192,icon-512,icon-maskable-512}.png`, `components/pwa/service-worker-register.tsx`, `scripts/seed-data.mjs`, `tests/t8/*` (policy, guards, seed conformance, seed script, docs drift, `helpers/mock-fetch.mjs`), `DEMO_CHECKLIST.md`, this file.
**Modified:** `app/layout.tsx` (manifest link, theme colour, registrar), `next.config.ts` (no-cache header for `/sw.js`), `scripts/seed-firestore.mjs` (rewritten), `tests/t7/guards.test.ts` (pins re-baselined, see below), `README.md`, `documentation.md`, `AGENT_IMPLEMENTATION_CONTEXT.md`.
**Deleted:** `T8_HANDOFF.md`.
**Unchanged on purpose:** `firestore.rules`, `firestore.indexes.json`, `firebase.json`, `.firebaserc`, `.env.example`, `package.json`, `package-lock.json`, `lib/firebase/{messaging,config}.ts`, `public/firebase-messaging-sw.js`, everything under `app/api`.

## The offline shell
`components/pwa/service-worker-register.tsx` registers `/sw.js` (scope `/`, `updateViaCache: "none"`) in **production builds only**. The worker is **fail-safe**: it handles a request only when it matches an explicit allowlist, and does nothing for everything else (the browser behaves as if there were no worker).

| Request | Behaviour |
|---|---|
| Non-GET, cross-origin (Firestore, Auth, Gemini, App Check, map tiles), `/api/*`, `/__/*`, `/sw.js`, `/firebase-messaging-sw.js`, `Authorization`, RSC, Range, `?_rsc`, encoded `%2e`/`%2f`/`%5c` paths | Never handled |
| Navigation to `/`, `/home`, `/login` | Network first; the stored copy is used only if the network fails; stored only if plain `200`, same-origin, HTML, not redirected, not `no-store`/`private`, no cookie |
| Any other navigation (including `/dashboard`, `/rescue`) | Network first; **never stored**; `offline.html` only if the network fails |
| `/_next/static/**` | Cache first (content-hashed), capped at 150 entries |
| `/offline.html`, `/icons/icon-192.png` | Precached at install, cache first |
| `/RapidAID logo.png`, `/logo.svg` | Network first, stored copy only when offline |

Lifecycle: `skipWaiting` and `clients.claim` (safe: caches are static-only and versioned); `activate` deletes only older `rapidaid-*` caches. Bump `VERSION` in `sw.js` if the caching policy changes.

**Honesty rules (do not break):** Firestore's persistent cache, not the worker, is responsible for application data and alert freshness. The worker never caches `/api/alerts` and cannot make an alert look current. A device must open the app online before the shell works, and the **first** online visit only installs the worker: a page is stored only when it is loaded while the worker controls it, so each of `/`, `/home`, `/login` needs one further online load (reload once). Not verified in a real browser. Maps are blank offline (tiles are intentionally not cached).

**Disabling it:** ship a `sw.js` that calls `self.registration.unregister()` and deletes every `rapidaid-` cache; the registrar can then be removed. Users can also use DevTools, Application, *Unregister* and *Clear site data*.

## Coexistence with the Firebase messaging worker (read before any push work)
- `public/firebase-messaging-sw.js` is **not registered by the app**. Only `requestPushPermissionAndSaveToken` in `lib/firebase/messaging.ts` registers it, and nothing calls that function (guarded by `tests/t8/pwa-guards.test.ts`).
- **Shared-scope hazard:** `messaging.ts` registers it with `register("/firebase-messaging-sw.js")`, i.e. the default scope `/`. A browser keeps one registration per scope, so registering it would **replace** `sw.js` at the same scope and silently remove the offline shell (and the reverse). T8 deliberately left `messaging.ts` untouched.
- **Future push work must** register the FCM worker with its own scope, for example `{ scope: "/firebase-cloud-messaging-push-scope" }` (the FCM SDK's own default), pass that registration to `getToken`, and keep `sw.js` at `/`; or fold push handling into one worker deliberately. Update the guard tests in the same change.
- The FCM worker still logs the full push payload with `console.log` (browser console only). Remove that before enabling push.

## Hash pins (`tests/t7/guards.test.ts`) re-baselined in T8
Three pins were updated, each verified, and nothing was loosened:
1. `public/firebase-messaging-sw.js`: the owner's `git diff 4966cee..HEAD` was reverse-applied to the current file and reproduces the previous pin (`d126d447...`) exactly. The change is formatting plus the notification icon and badge moving from `/logo.svg` to `/RapidAID logo.png`. No push or Firebase configuration change.
2. `package.json` and 3. `package-lock.json`: Leaflet and `@types/leaflet` were added after T7. T8 adds no dependency.
All other pins (rules, indexes, `firebase.json`, `.firebaserc`, `messaging.ts`, `config.ts`) still match. The public-scripts assertion now allows exactly `firebase-messaging-sw.js` and `sw.js`.

## Seed (`scripts/seed-firestore.mjs`, `scripts/seed-data.mjs`)
Development projects only. Creates 8 reports, 2 escalation-log entries, 3 alerts and 3 `alertAudit` records, **create-only** (Firestore `createDocument`): an existing document is skipped, never replaced; there is no update, delete or cleanup logic. All ids start with `seed-`; report text starts `[DEMO DATA]`, alert titles `[DEMO]`; fictional Kolkata coordinates; `processedBy: "manual"`, `confidenceScore: null`, no AI labels, no photo URLs; canonical report, escalation and alert schemas (proved against the real validators, `planAutoEscalation` and `planCreateAlert` by `tests/t8/seed-conformance.test.ts`). The `resources` collection is no longer seeded (the app has no consumer).
- **Accounts are not touched by default.** `SEED_CREATE_TEST_USERS=yes` (with `SEED_TEST_PASSWORD`, 14+ characters, and the API key) creates only NEW accounts; an existing account, its claims and its `users` document are left exactly as they are.
- Report owners are synthetic ids (`seed-citizen-00N`). Responders read every report (rules and queries use `assignedDashboard`, not `userId`); citizen accounts do not see these reports.
- Safety: typed `SEED_CONFIRM_PROJECT`; refuses the `.firebaserc` default project unless `SEED_ALLOW_DEFAULT_PROJECT=yes`; shell variables win over `.env.local`; `SEED_DRY_RUN=yes` validates and prints without any login or network.
- The old script may already have been run against some project. Its legacy documents (ids like `rep-med-001`, `alert-001`) are unrelated to the new `seed-` ids and were not cleaned up.
- The reports are time-relative; two are unacknowledged on purpose so a real sweep can show escalation.

## Tests (executed by the previous agent, scratch Linux copy)
See `AGENT_IMPLEMENTATION_CONTEXT.md` section 23.9 for the exact counts and commands. `tsx --test` needs file paths, not directories.

## Known limitations and not-verified items
- No live Firebase, no browser, no real device, no Vercel: service-worker behaviour was verified in a Node sandbox with a fake Cache API and network, plus HTTP header checks against `next start`. Real-browser install, offline reload, DevTools cache inspection and Lighthouse are for the owner (`DEMO_CHECKLIST.md`, section 5).
- Firestore's response to a duplicate `createDocument` is documented as HTTP 409 `ALREADY_EXISTS`; the seed treats 409 as "skipped". This was exercised against a mock, not the live API.
- First offline visit is impossible; maps are blank offline; cached navigations are keyed by pathname.
- `public/RapidAID logo.png` and `app/favicon.ico` are the same 1920x1795, 407 KB PNG (the `.ico` is a mislabelled PNG). Left alone (no redesign); worth resizing later.
- The README now links a demo video (added after T8; not viewed by the agent).
- Open owner items from earlier handoffs remain (deployed rules/indexes/App Check state, `maxDuration = 60` on the owner's plan). The test-account passwords have been changed (owner-confirmed 2026-12-30).

## Future FCM / push (not part of T8 unless the owner asks)
*Update 2026-12-30: the current plan and records are in section 24 of `AGENT_IMPLEMENTATION_CONTEXT.md`, which supersedes the notes below (FIDs replace `getToken`).*
Needs its own plan: permission UX, VAPID key, `pushSubscriptions` (or equivalent; several tokens per user), a **separate service-worker scope** (see the hazard above), recipient selection using `geoCells` and `isWithinAlert`, honest delivery wording (never "delivered" without confirmation), a rules and index review, and updating the existing 10.13-compat worker.

## Working rules (from the context file)
Plan first and wait for approval (unless implementation is explicitly approved); one consolidated patch per iteration (LF diff, verified with `git apply --check --ignore-whitespace` on a fresh CRLF copy); update `AGENT_IMPLEMENTATION_CONTEXT.md` in every patch; Spark/free tier only; no deploys, commits or Console changes; never claim checks you did not run; never log or return report or alert content from server code; SOS reports are never deduplicated or merged.
