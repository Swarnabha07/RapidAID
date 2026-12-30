# RapidAID — Agent Implementation Context

> Self-contained handover for any future Claude / Codex agent. Read it fully before doing anything.
> Update it after EVERY implementation iteration: keep earlier decisions, correct anything that became outdated, append progress.
> Last updated: **2026-12-30, with the FCM-0 (security and documentation) patch, based on `main` at `7ac1d91`. T1-T8 are COMPLETED and merged (T8: PR #11, merge commit `08840e1`). T1-T7 are deployed (T6: production cron sweep verified; T7: production-tested; owner-confirmed). T8 production deployment and verification are UNCONFIRMED. FCM / push notifications are NOT implemented; section 24 holds the approved plan and the current FCM record.**

## 0. Handover status at a glance

| Phase | Status |
|---|---|
| T1 — Security lockdown | **Completed.** Merged into `main` (`bf723f2`). Owner-confirmed Vercel Preview test and Firestore rules emulator run (see section 7). |
| T2 — Canonical schema | **Completed (owner-confirmed 2026-11-25).** Merged into `main` (PR #5, merge commit `4cf75f0`), pushed, deployed on Vercel; updated Firestore rules and indexes deployed to Firebase; production smoke test passed (existing report/SOS flows work, new reports follow the T2 schema, old reports remain readable). Automated T2 checks the owner reported: TypeScript, 39/39 schema/unit tests, 29/29 rules emulator tests, production build. **T2 is closed: do not reopen or modify it.** |
| T3 — Hybrid AI + App Check | **Completed (owner-confirmed 2026-11-27).** Merged; Firebase AI Logic, Gemini Developer API, App Check, reCAPTCHA Enterprise and the Vercel production environment are configured; local, production, emulator and CLI checks passed; hybrid AI verified in production. **T3 is closed: do not reopen it.** Section 15 is the T3 record. |
| T4 — Report intake UI | **Completed and merged (owner-confirmed in the T6 prompt).** *Historical note:* implemented in a patch (2026-11-27; baseline = the owner's supplied `RapidAID-T4-source.zip`, stated to be in sync with GitHub `main`; the commit hash was not verified).** Counts as COMPLETED only after the owner applies it, runs the owner checks in section 16.7, and merges it. Section 16 is the T4 record. |
| T5 — Responder actions and dashboards | **Completed and merged (owner-confirmed in the T6 prompt).** *Historical note:* implemented in a patch (2026-11-28; baseline = the owner's supplied `RapidAID-T5-source.zip`, stated to be in sync with GitHub `main`; no `.git` in the ZIP, so no commit hash is claimed).** Counts as COMPLETED only after the owner applies it, runs the owner checks in section 20.6, and merges it. It assumes T4 is merged (the ZIP already contained T4). Section 20 is the T5 record. |
| Admin-auth regression fix ("Jose fix") | **Merged.** `firebase-admin -> jwks-rsa -> jose@6` (ESM-only) crashed with `ERR_REQUIRE_ESM`; fixed by an `overrides` entry pinning `jose` to 5.x inside `jwks-rsa` only; guarded by `tests/security/admin-auth-load.test.ts`. Do not remove the override. |
| T6 — Process (dedupe), automatic escalation, real Escalation Watch | **Completed (owner-confirmed): merged into `main`, deployed, and the production cron sweep was verified.** Section 21 is the T6 record. |
| T7 — Alerts (M1-M4, M6) | **Completed (owner-confirmed): implemented in `T7_IMPLEMENTATION.patch`, applied, committed, pushed and merged through PR #10, deployed, production-tested by the owner (355 tests, TypeScript and production build passed at merge).** **M5 (FCM/push) was excluded and is deferred (still not implemented).** Section 22 is the T7 record. |
| Post-T7 frontend and branding (owner) | **Merged (`49c5bbb`, `feat: update landing page and application branding`).** Interactive Leaflet/OpenStreetMap map with fictional Kolkata markers on the landing page response overview, Leaflet CSS and popup styling, new favicon and RapidAID logo across navbar, footer, citizen header and both sidebars; `leaflet` and `@types/leaflet` in `package.json`/`package-lock.json`; `public/firebase-messaging-sw.js` changed by formatting plus the icon/badge moving to `/RapidAID logo.png` only (no push, no config change). |
| T8 — Offline shell, seed/docs alignment, demo checklist | **Completed and merged** through PR #11 (merge commit `08840e1`, 2026-11-29). **Production deployment and verification are unconfirmed.** Section 23 is the T8 record; `POST_T8_HANDOFF.md` is the practical handoff. *Historical note:* delivered as `RAPIDAID_T8_IMPLEMENTATION.patch` and described as not merged until the owner applied it. |
| FCM-0 — Security and documentation | **Prepared as `RAPIDAID_FCM0_v2.patch` (2026-12-30), awaiting owner apply/commit.** Documentation only. Section 24. |
| FCM-1 / FCM-2 — Push notifications | **Not started.** FCM-1 needs the owner's explicit approval of section 24.5. |

- Baseline for the T3 patch (historical): GitHub `main` at commit **`4cf75f0`** (`Merge pull request #5 from Swarnabha07/feature/t2-canonical-schema`). The supplied source ZIP matched it (compared ignoring CRLF; the ZIP has no `.git` and omits `.env.example`, which exists on `main`).
- **Anonymous emergency access exists**: see section 9. Preserve it.
- **Firestore rules and indexes (T2) were deployed by the owner** after merge (owner-confirmed). The agent cannot read the deployed state. **T3 changes neither rules nor indexes.**
- **Test accounts are retained** (owner decision, section 5). Their publicly known passwords were changed by the owner (owner-confirmed 2026-12-30). Do **not** delete the accounts or change their passwords unless the owner explicitly approves.
- **AI suggestions are a client-side advisory module (T3). T4 uses it in the full report form only (optional, per-field confirmation); one-tap SOS and Quick Start never touch AI. `/ai-check` stays admin-only.** No report is ever stored as AI-processed: every report is still `processedBy: "manual"`, `confidenceScore: null` (decision D1-A, section 3). The legacy `lib/firebase/ai.ts` was deleted in T3.

> **How to read the records:** the table above is the current status. Phase sections below were written at implementation time, so wording in them such as "implemented in a patch", "not merged" or "counts as completed only after" is history, not current status.

## 1. Global rules for every future agent (prominent — follow all of them)

1. The owner is a beginner-friendly **Windows PowerShell** user: give exact PowerShell commands and briefly explain important consequences in plain language.
2. **Inspect the current repository and relevant files before proposing or implementing anything.** Do not assume this document is perfectly current; if the repo disagrees, trust the repo and say so.
3. **One iteration at a time, one consolidated patch per iteration.**
4. **Plan first, code second:** give a concise implementation plan and **wait for explicit owner approval** before coding.
5. After approval, return a **unified diff patch only**. Never edit the owner's repository directly.
6. **Include the updated `AGENT_IMPLEMENTATION_CONTEXT.md` in every implementation patch** (re-created as a coherent whole, not just appended).
7. **Never** commit, push, deploy, change Firebase project settings, alter accounts, or run destructive commands.
8. Preserve the existing architecture and UI unless the approved scope requires a change. No redesign.
9. No unnecessary dependencies and no package upgrades. (`@firebase/rules-unit-testing` is an existing devDependency, added by the owner in `39dfc47`. T4 added, with owner approval, exactly `leaflet@1.9.4` and `@types/leaflet@1.9.23`, both pinned; the lockfile also gained the transitive `@types/geojson`. Do not add others without approval; `react-leaflet` was deliberately NOT added.)
10. **Firebase Spark (free) plan only.** No Blaze upgrade, no Cloud Functions, no paid scheduler, no paid services, no Cloud Storage. (Linking billing would also end the Gemini Developer API free tier.) No Gemini API key and no other new secret: Firebase AI Logic uses a Google-managed service account behind the Firebase project, and the web `apiKey` only identifies the project.
11. **Do not invent** test results, credentials, data, deployment status or features. Never claim a test passed unless it was actually run; say plainly what was NOT run. Separate: *executed by the agent*, *owner-confirmed*, *not run*.
12. **Never print, request, commit or include** `.env.local`, service-account JSON, private keys, tokens or passwords (in answers, patches or this file).
13. **No account deletion and no password rotation without explicit owner approval.**
14. **Custom token claims are the only trusted authorization role source.** `users/{uid}.role` in Firestore is only a display mirror.
15. **Every new email/Google account defaults to `victim`.** Elevated roles (`medical`, `rescue`, `admin`) are granted only by trusted local Admin SDK provisioning (`scripts/set-role.mjs`). Anonymous accounts have no claim and are treated as `victim` (section 9).
16. **AI is advisory only:** no autonomous medical decisions, no false promises that help is coming, no fabricated AI provenance (never label a report "on-device" or "cloud" unless that is what actually ran, and never trust a client's claim of it).
17. **SOS reports must never be automatically deduplicated or merged.**
18. Any scheduling/automation must be described honestly according to its real reliability and free-tier limits (never claim real-time guarantees that an external free cron cannot give).
19. Keep demo data simulated; never expose real victim information.
20. Do not change existing custom claims or Firestore role mirrors unless an audit shows a real mismatch **and** the owner approves the change.
21. **Never assume the owner approved a deployment, a Firebase Console change, a billing/plan change or a Vercel setting.** State what the owner must do, and wait.

## 2. Project overview

RapidAID: offline-first, AI-assisted disaster-response reporting and coordination web app for the Google #BuildHybridAI 2026 hackathon (Firebase AI Logic hybrid inference is the intended centrepiece; it is **not built yet**). *(Status 2026-12-30: that wording predates T3. Hybrid inference is built and was verified in production; hackathon judging has ended.)*
Repo: github.com/Swarnabha07/RapidAID · Live: rapid-aid-two.vercel.app · Firebase project id: `rapidaid-9c11e`.
Roles: citizen (`victim`), `medical`, `rescue`, `admin`. The app assists human responders; it must never make autonomous medical decisions or promise that help is coming.

Team: Swarnabha Banerjee (owner; backend, AI Logic, API integration; uses Claude Free + Codex Free; learning backend), Abhirup Sarkar (frontend, security testing), Rana Pratap Roy (backend, Firestore, auth), Snehasish Saha (dashboards, UI, demo).

Stack (installed, verified from `package.json` / `node_modules`): Next.js 16.4.6 (`cacheComponents: true`, Turbopack), React 19.3.0, TypeScript 5, Tailwind 4.3.3, firebase JS SDK 13.3.0 (with `@firebase/ai` 3.1.0), firebase-admin 14.5.1, Firestore, Firebase Auth, Vercel hosting. devDependency `@firebase/rules-unit-testing ^6.0.0` (Firestore rules emulator tests).
Also installed (added in T4 and after): `leaflet ^1.9.4` and `@types/leaflet` (citizen location picker, responder incident maps, landing-page map; OpenStreetMap tiles). NOT installed (and no longer claimed by README/documentation since T8): shadcn/ui, Framer Motion, next-pwa, Remote Config. There is no `functions/` directory. **Firebase App Check is initialised for Firebase AI Logic only (T3, `lib/firebase/app-check.ts`).** T8 added a hand-written PWA manifest and offline-shell service worker (`public/sw.js`); the FCM service worker is not registered by the app.

Pages: `/` landing, `/login`, `/home` (citizen, also reachable by anonymous visitors), `/dashboard` (medical, admin), `/rescue` (rescue, admin).
API routes: `/api/auth/role`, `/api/reports`, `/api/reports/[id]`, `/api/reports/[id]/duplicate` (T6), `/api/system/sweep` (T6), `/api/alerts`.
Key code: `lib/firebase/{config,auth,firestore,ai,messaging,admin,server-auth}.ts`, `lib/types/*`, `lib/server/report-security.ts` (T1; responder state machine), `lib/constants/report.ts` and `lib/validation/report.ts` (T2; canonical schema and shared validator).

## 3. Approved decisions and constraints

- **Spark only** (rule 10). Privileged work = Next.js server routes (Admin SDK on Vercel). Scheduled work = an external HTTP cron calling a secured route (plus a responder-dashboard sweep as backup), described honestly (rule 18).
- All responder actions and privileged writes go through authenticated Next.js server routes.
- Citizens create reports with the Firestore client SDK (keeps offline persistence). **No second offline queue.** A server fallback (`POST /api/reports`) exists for when the client write is rejected.
- Every new email/Google account = `victim`; elevated roles only via `scripts/set-role.mjs`.
- Custom token claims are the only trusted role source (rules and server).
- Keep existing UI/architecture; no redesign; no new dependencies; no package upgrades.
- Process: plan -> approval -> code; one consolidated patch per task (T1..T8) with PowerShell apply commands.
- Owner works on Windows (working tree CRLF, git index LF). Patches are LF; apply with `git apply --ignore-whitespace` (a plain `git apply` fails on CRLF files — verified in T1).
- Read `AGENTS.md` and the installed Next docs (`node_modules/next/dist/docs/`) before touching Next code (this Next version has breaking changes). Already read in the audit: Route Handlers + Cache Components (GET handlers may be prerendered unless they use request/runtime/uncached data; `params` is a Promise; both `middleware.md` and `proxy.md` exist in this version).
- Historical note: the original "exposed test credentials must not remain usable" constraint has been superseded by the owner's decision in section 5 (accounts retained, rotation deferred). Update 2026-12-30: rotation is no longer deferred; the owner has changed the passwords (section 24).

### T2 decisions (owner-approved, 2026-11-24)
1. Canonical constants in `lib/constants/report.ts`; browser-safe shared validation and report building in `lib/validation/report.ts`; `lib/server/report-security.ts` re-exports for compatibility.
2. The citizen-create document shape is unchanged except: `processedBy` is pinned to `"manual"` and `confidenceScore` to `null` for direct citizen writes; `accessConditions` is an optional key; `assignedDashboard` must equal the routing of `category`. `processedAt` and `escalationLevel` are server-managed, type-level additions only.
3. Client initial activity-trail wording is canonical (`"Emergency report created"` / `"⚡ Emergency SOS Triggered"`, note `"Instant SOS beacon"`).
4. No npm scripts and no dependencies were added.
5. `lib/types/user.ts` was reviewed and left unchanged (section 10.6).
6. `lib/types/alert.ts` was aligned with what `/api/alerts` really writes, without touching the alerts route (T7).
7. Misleading "AI triage" dashboard labels were replaced with neutral wording.

### T3 decisions (owner-approved, 2026-11-25)
- **D1 — Option A:** AI gives suggestions only; the person confirms or overrides. Reports stay `processedBy: "manual"` / `confidenceScore: null`. **No AI provenance is stored.** (Option B, a client-declared `aiAssist` block, may be revisited in T4 only together with a rules change.)
- **Cloud model:** `gemini-3.5-flash-lite` (Gemini Developer API through Firebase AI Logic, free tier). It is listed by the official models page as supporting structured output; free-tier quotas for it were **not verifiable** (see 15.9). Override with `NEXT_PUBLIC_GEMINI_MODEL`.
- **Diagnostics:** temporary admin-only `/ai-check` page (T4 may remove it).
- **Legacy module:** `lib/firebase/ai.ts` deleted (it was imported nowhere).
- **App Check:** standard (not limited-use) tokens; no replay protection yet. Provider = **reCAPTCHA Enterprise** (the handover's earlier "reCAPTCHA provider" meant this). Production domain only; localhost = debug provider; Vercel Previews get no token (manual/on-device only).
- **Free tier only:** Spark, Gemini free tier, no Blaze, no Cloud Functions, no Gemini API key.


### T4 decisions (owner-approved, 2026-11-27)
- **D1 kept:** AI provenance unchanged: reports stay `processedBy: "manual"`, `confidenceScore: null`; no `aiAssist` block; no rules change.
- **D2:** add only `leaflet` and `@types/leaflet`; no React Leaflet.
- **D3:** OpenStreetMap standard tiles with attribution, following OSM's public tile usage policy; no offline tile download, prefetch or bulk caching.
- **D4:** SOS category/urgency/description unchanged (`medical`, `critical`, canned text). The audit's "route content-free SOS to rescue" is still NOT applied: T5/T6 may revisit it only with owner approval.
- **D5:** `/ai-check` stays admin-only.
- **D6:** fake citizen history rows removed; a real empty state is shown.
- **D7:** failures are tracked in memory for the current page session only; limitations documented in 16.5.
- Offline map rule: the form must work with GPS or typed coordinates; never block submission on the map or its tiles; never claim an offline map.

### T5 decisions (owner-approved, 2026-11-28)
- **D1:** the unsupported rescue "Fire" and "Evacuation" tabs were removed (no invented categories).
- **D2:** "Mark in progress" was removed: the server has no such action (acknowledge already moves `received` to `in_progress`; a second acknowledge is a 409). The T1 state machine is unchanged.
- **D3:** assignment is a free-text unit/team name (server `unitName`, 1-80 chars); there is no roster.
- **D4/D5:** `limit(100)` on the existing `(assignedDashboard, urgencyWeight desc, createdAt desc)` index, with a truncation notice. No new index. No fallback query: a missing index shows an explicit error.
- **D6:** AI summaries are DEFERRED (no new AI, route, secret or cost in T5).
- **D7:** both responder maps are one shared read-only Leaflet component (no `react-leaflet`).
- **D8:** escalation has a required reason and a target urgency that cannot be lower than the current one; verified against `planReportAction` in tests.
- **D9:** labels are truthful ("Reported urgency", "Priority", "Assigned"); nothing implies AI processing or human confirmation that did not happen.
- **D10:** watch panels show real elapsed time; policy thresholds are informational ("automatic escalation is not active yet").
- **D11:** fake badges and the notification dot were removed; the Live indicator reflects snapshot state; unsupported nav/search/notification controls are visibly disabled.
- **T5/T6 boundary (owner correction):** NO duplicate hiding, merging or suppression in T5. Every loaded report stays visible; SOS reports are never deduplicated. `isDuplicateOf` is only displayed (rescue context link). A test guards this.

### T6 decisions (owner-approved, 2026-11-28; the earlier planning phase is complete, do not re-plan)
1. **Scheduler:** cron-job.org (external, free) calling `POST /api/system/sweep` with `Authorization: Bearer <CRON_SECRET>`; the responder dashboards are a BACKUP trigger (about every 5 minutes while mounted, online and visible). No Cloud Functions, Cloud Scheduler, paid infrastructure or Vercel Hobby cron.
2. **Auto-linking:** only an unambiguous match (exactly one eligible primary AND the new report's urgency not higher than the primary's). Ambiguous matches, higher-urgency reports and truncated scans go to human review.
3. **Queue:** linked duplicates collapse under the primary with a counter and a Show-all disclosure; never hidden when unsafe; SOS never grouped.
4. **`peopleAffected`:** never added, subtracted or otherwise modified by links or unlinks; the number of linked reports is shown separately.
5. **Human review:** confirm, dismiss and unlink, all validated by the server; the client cannot choose an arbitrary primary.
6. **Firestore:** one new composite index `(status, escalated, urgency, createdAt ASC)`; `firestore.rules` NOT changed.
7. **One consolidated patch** including the review UI.
Other defaults kept: one automatic escalation per report, clock = `createdAt`, linked duplicates and resolved primaries excluded, SOS never linked but still eligible for automatic escalation.

### T7 decisions (owner-approved, 2026-11-29; the planning phase is complete, do not re-plan)
D1-D11 are listed in section 22.2 (creator data only in server-only `alertAudit`; M5/FCM excluded; every responder may create any severity and cancel any alert; hardened public GET; 7 day / 24 h / 25 km limits; no legacy cleanup; test-account credentials untouched; `PATCH /api/alerts/[id]` for cancellation). A hand-written service worker with its own scope and a `pushSubscriptions` collection are FUTURE decisions only.

### Audit recommendations (treated as approved unless the owner objects — confirm when each task starts)
- Escalation (single MVP policy, resolves a documented conflict between the handoff docs): unacknowledged = `status == "received"`; **critical 10 min, high 20 min; 5-minute sweep**; sets `escalated`, `escalatedAt`, `escalationLevel`, high -> critical (weight 3); writes `escalationLog` + activity entry; idempotent via the `escalated` guard. The thresholds now live in `ESCALATION_POLICY` (`lib/constants/report.ts`); T6 must use them and replace the demo thresholds (2/5/10/20) and the non-existent "Medium" level in `escalation-watch.tsx`.
- SOS with no medical content routes to `rescue`, critical. *(Recommended in the audit; the owner's approval of this specific routing is not separately recorded — reconfirm in T4.)* SOS reports are never auto-merged (rule 17).
- Dedupe: same category, <=30 min, <=0.5 km (Haversine); oldest non-duplicate is primary; transaction; `FieldValue.increment` on `peopleAffected`; idempotent via `processedAt`; duplicates hidden from queues; uncertain duplicates go to human review.
- App Check: reCAPTCHA provider, debug token for localhost. Per the official hybrid-inference page (as read during the original audit; not re-verified since), Firebase automatically enforced App Check for Firebase AI Logic in all projects on 2 Nov 2026; the repo has no App Check, so cloud Gemini calls from the client probably fail today (console state not inspected).
- Cloud model default: the code/`.env.example` currently use `gemini-3.5-flash`; the audit recommended `gemini-3.5-flash-lite` via env var. The model-list pages changed between snapshots seen, so **re-verify on the official Firebase "Models" page before T3**; `gemini-3.5-pro` in the current `SUPPORTED_GEMINI_MODELS` list was not found in the lists retrieved.
- Hybrid AI must use `getGenerativeModel(ai, { mode: InferenceMode.PREFER_ON_DEVICE })` + `initializeDeviceModel()` after a user gesture (desktop Chrome 139+; on-device is single-turn; text/image input only); take the inference source from the SDK response (`inferenceSource`, section 15.2), not from the UI. Phones mostly get cloud or manual input — say so plainly in the demo.
- Offline shell: minimal hand-written service worker + manifest (no new package). Firestore persistence alone does not make the app load offline.
- Voice note: no audio storage (stretch: small base64 clip in Firestore). Cloud Storage for new buckets is believed to need Blaze (unverified) — avoid.
- FCM targeting: in-app alert feed first; push uses coarse `geoCell` + exact Haversine, radius cap 25 km, `in` queries chunked by 30; opt-in location consent.
- Firestore cannot do native radius queries; never rely on a simple lat/lng range query.

## 4. Implementation status and Git state

| Task | Status |
|---|---|
| T1 Security lockdown | **Completed; merged into `main`.** Owner-confirmed Preview test + rules emulator run. |
| T2 Canonical schema, shared constants/types/validators, indexes, truthful mappers | **Completed; merged (`4cf75f0`), deployed, smoke-tested (owner-confirmed).** |
| T3 Hybrid AI (official InferenceMode) + App Check | **Completed; merged, configured, verified in production (owner-confirmed 2026-11-27)** (section 15) |
| T4 Report intake UI (text form, Leaflet location picker, optional AI confirmation, non-blocking submit, real sync states) | **Completed; merged (owner-confirmed)** (section 16) |
| T5 Responder actions and dashboards (real data only, truthful action feedback, `limit(100)`, shared Leaflet map; summaries deferred) | **Completed; merged (owner-confirmed)** (section 20) |
| T6 Process (dedupe) + automatic escalation + sweep route + review UI + real Escalation Watch | **Completed; merged into `main`, deployed, production cron sweep verified (owner-confirmed)** (section 21) |
| T7 Public alerts (create dialog, citizen feed, `geoCells`, cancellation, hardened GET; **no FCM**) | **Completed; merged (PR #10), deployed, production-tested (owner-confirmed)** (section 22) |
| T8 PWA shell, seed/docs alignment, demo checklist, end-to-end test | **Completed; merged (PR #11, `08840e1`); production deployment and verification unconfirmed** (section 23) |

### Git history relevant to this handover (verified from GitHub, 2026-11-24)
- Branches: `main`, `security/t1-lockdown` (tip `45fad82`), `feat/api-routes`, `feat/firebase-integration` (the last two are old).
- `bf723f2` — merge: T1 security lockdown (T1 tip `45fad82` is an ancestor of `main`).
- `39dfc47` — feat: support anonymous emergency report submissions (anonymous auth in the two citizen components, `getCurrentLocation`, `firebase.json` anonymous provider, the rules emulator test suite, `firebase.rules-test.json`, the `@firebase/rules-unit-testing` devDependency).
- `f998cd7` — fix: connect emergency help buttons to anonymous authentication (`components/landing/emergency-help-button.tsx` and the landing navbar/hero/closing CTA). **This was `main` HEAD when T2 was written.**
- The supplied source ZIP had identical content to `main@f998cd7` (compared ignoring CRLF; the ZIP has no `.git`).
- *Added 2026-12-30 (read from GitHub):* `08840e1` is the merge of PR #11 (T8). `main` then advanced to `7ac1d91` (PR #12, which added `public/sitemap.xml` and a test-account table with passwords to `documentation.md`, and two README commits for the demo video).
- `7091a9b` — feat: implement T2 canonical report schema; `4cf75f0` — Merge pull request #5 (`feature/t2-canonical-schema`). **`4cf75f0` was `main` HEAD when the T3 patch was written** (verified from a fresh GitHub clone; the ZIP matched it ignoring CRLF).

## 5. Test accounts and role audit (owner decision — supersedes the earlier "delete the test accounts" advice)

> **Status update (2026-12-30, owner-confirmed):** the four passwords have been changed and are no longer published in current documentation. The text below is the earlier decision, kept as history.

*Earlier decision (the retention part still applies; the rotation deferral is superseded):*

**Decision (explicit, from the owner): retain all four existing test accounts, their existing Firebase Auth UIDs and their Firestore user documents. Do not delete them. Password rotation is intentionally deferred until the owner decides to do it.**

| Email | Existing UID | Intended role |
|---|---|---|
| victim@rapidaid.test | z6TqvV5JgaS0LennYIGEdg3f0ik2 | victim |
| medic@rapidaid.test | p4udtU8frJXHJuZHy9Mz6FYbbrx2 | medical |
| rescue@rapidaid.test | MhhtbuRwiPUlrahFVLSgVqE8ySh2 | rescue |
| admin@rapidaid.test | Mm8jszhP74N9mRbObp8CmKjIFdK2 | admin |

Two other existing Firebase accounts were **not** modified: `H7f71pzRUkVEhoHw3YjDIAvtl992` and `mAM5SbWKRhg5aPq36Rqdk7ntP6z1`. (Anonymous accounts created by visitors since `ensureEmergencyUser()` shipped are additional and are not tracked here.)

**Read-only role audit already run by the owner (during T1):** `node scripts/set-role.mjs --list --project rapidaid-9c11e`
- 6 Auth accounts checked. `medic`: claim `medical`, mirror `medical`. `rescue`: claim `rescue`, mirror `rescue`. `admin`: claim `admin`, mirror `admin`. No mismatches reported. The victim account did not appear in the elevated/mismatch output (`--list` prints only elevated or mismatched accounts).
- **No role changes were made by this audit.** Do not change existing claims or mirrors unless a future audit shows a real mismatch and the owner approves.

**Outstanding security risk (historical, as recorded before 2026-12-30; superseded by the status update at the top of this section):** the old test-account passwords were previously committed to the public Git history of the repository (in `scripts/seed-firestore.mjs`) and must be treated as permanently compromised. The `admin`, `medic` and `rescue` test accounts hold elevated roles, so anyone who found those passwords could sign in with those roles. Recommend rotating all four passwords later; **do not rotate or delete without explicit owner approval.** **Current:** the passwords have been changed (owner-confirmed); no further rotation is pending.

## 6. Local service-account setup (local only)

- The owner created a Firebase service-account JSON **outside the repository** at `$env:USERPROFILE\.config\rapidaid\service-account.json`, generated from the existing `FIREBASE_SERVICE_ACCOUNT_KEY` in `.env.local` without displaying the secret.
- A PowerShell session variable `GOOGLE_APPLICATION_CREDENTIALS` can point at that file (a session variable does not persist to new sessions unless set again).
- `scripts/set-role.mjs` accepts `GOOGLE_APPLICATION_CREDENTIALS` or `--key <path>`.
- `.env.local` is ignored by Git (`service-account*.json` is also gitignored). Never print, request, commit or put the JSON in a patch.
- The owner confirmed the Vercel Firebase Admin environment variables are configured. This credential setup is local only: never instruct the owner to add the JSON file or its contents to Vercel.

## 7. T1 — Security lockdown (COMPLETED, merged) — what was done

**Verification status of T1 (be precise):**
- **Owner-confirmed (not independently verified by an agent):** T1 was tested successfully on a Vercel Preview deployment with no issues or regressions; the existing Firestore rules emulator suite (`tests/firestore/firestore.rules.test.mjs`) was run against the T1 `firestore.rules` and completed successfully. **The exact historical output and test counts are unavailable**, so neither confirmation can be quoted as numbers.
- **Executed by an agent in a scratch Linux clone (T1 time):** `npx tsc --noEmit` exit 0; `npx --yes tsx --test tests/security/report-security.test.ts` 13/13; `npx next build` succeeded; `next start` smoke test of 7 unauthenticated probes returned HTTP 401; `node --check` on both scripts; argument-validation checks of `set-role.mjs` and the seed guards.

New in T1:
- `scripts/set-role.mjs` — trusted role provisioning/demotion and `--list` audit (Admin SDK). Validates arguments before loading credentials; confirmation prompt (`--yes` to skip); revokes refresh tokens; mirrors the role into `users/{uid}`; `--list` shows elevated accounts and claim/mirror mismatches.
- `lib/server/report-security.ts` — pure responder state machine: `planReportAction` (T2 moved the creation validation out; see section 10).
- `tests/security/report-security.test.ts` — 13 unit tests (node:test; run with `npx --yes tsx --test ...`; tsx is NOT a dependency).

Modified in T1:
- `app/api/auth/role/route.ts` — POST never reads a role from the body; keeps an existing valid claim, otherwise sets `victim`; mirrors the role to `users/{uid}`; GET returns the claim role. Response `{success, role, claimsUpdated}`.
- `lib/firebase/server-auth.ts` — `verifyIdToken(token, true)` (revocation check); role from the claim only (`normalizeRole`); removed the users-doc fallback; generic 401 messages; added `jsonError`, `getDashboardForRole`, `resolveActorName`.
- `app/api/reports/route.ts` — POST: strict validation; owner = token uid; server-computed status/weight/dashboard/timestamps; `mediaUrl` forced null; optional client `reportId` written with `create()` so nothing is overwritten (own-report retry -> 200 `duplicate:true`, otherwise 409); 20 KB body cap; no error-message leakage. GET: citizens own reports; medical/rescue only their own dashboard (403 otherwise); admin any; uses the `assignedDashboard + urgencyWeight + createdAt` index; limit 50.
- `app/api/reports/[id]/route.ts` — PATCH is action-based: `{action: acknowledge|assign|escalate|resolve, note?, unitName?, urgency?, reason?, resolutionNote?}`. Firestore transaction; enforces responder role, dashboard ownership (admin = both), valid transitions (acknowledge only from `received`; assign/escalate/resolve from any non-resolved status; resolved is final), urgency can only rise (`critical|high`), computed `urgencyWeight`, server timestamps, trusted actor (`acknowledgedBy` name + `acknowledgedByUid`; trail entries carry `actorUid/actorName/actorRole`), and an `escalationLog` document written in the same transaction (`type:"manual"`, `actor` = uid). **Breaking contract change** (the old loose-field body was removed; only `firestore.ts` called it).
- `firestore.rules` — role from `request.auth.token.get('role','')` only. `users`: read self/admin, create false, update only `displayName|preferredLanguage|fcmToken|lastActiveAt`. `reports`: read owner/any responder; create only with the exact initial shape; update/delete false. `alerts`, `resources`, `escalationLog`: client writes false. Default deny kept.
- `lib/firebase/auth.tsx` — no client-side `users` writes or role choice; after sign-in calls `/api/auth/role` then force-refreshes the token; role state comes from token claims (`normalizeRole`); profile doc is display-only; uses `onIdTokenChanged`. `signInWithGoogle(preferredRole?)` and `signUpWithEmail(..., role?)` keep their signatures but IGNORE the role.
- `lib/firebase/firestore.ts` — `acknowledgeReport`, `assignResponderUnit`, `escalateReportManual`, `resolveReport` keep their signatures (`responderName` ignored) and call the PATCH route through `sendReportAction`. They THROW on failure (dialogs still swallow errors — fix in T5).
- `components/login/login-page.tsx`, `lib/types/user.ts` (`USER_ROLES`, `DEFAULT_ROLE`, `isUserRole`, `normalizeRole`), `scripts/seed-firestore.mjs` (no hard-coded passwords; requires `SEED_TEST_PASSWORD` and `SEED_CONFIRM_PROJECT`; seed data still uses the OLD schema and re-sets claims of existing users by email, so never run it against production), `.env.example`, `README.md`, `documentation.md` (security/role notes).

T1 remaining limitations (as recorded at T1; see the update at the end of this paragraph): old test passwords are public (section 5); no rate limiting on API routes; offline responder actions are impossible by design; `GET /api/alerts` is public and returns `createdBy`/`createdByName`; `POST /api/alerts` still accepts a caller-supplied `alertId` and `active` (T7); responders can READ all reports but WRITE only their own dashboard (decide later whether reads should be dashboard-scoped); a role change takes effect after the user's next token refresh (rules cannot check revocation, so an old token keeps rules-level access up to 1 h). *Update 2026-12-30: the published passwords have been changed (owner-confirmed); the old values remain in Git history.*

## 8. Security decisions and important details

- Authorization never reads Firestore. Server role = verified-token claim; unknown/missing => `victim`.
- `acknowledgedBy` stays a display-name string (UI compatibility) plus `acknowledgedByUid`.
- **The citizen-create shape in `firestore.rules` and the shared builder must always match.** Any new field in the citizen payload needs: the constants (`NEW_REPORT_*_KEYS`), the builder/validator, `firestore.rules` (`hasOnly`/`hasAll` and a value check), and tests. `tests/schema/constants-rules-drift.test.ts` fails if the rules and constants diverge.
- **Provenance rule (T2):** a client cannot create a report that claims AI processing. Rules force `processedBy == 'manual'` and `confidenceScore == null`, and the builder ignores any client-supplied value. See section 15.7 for how T3 must treat this.
- Original audit findings fixed by T1: self-service role assignment via `/api/auth/role` and via the user-writable `users` doc; loose report create/update rules; report-ID overwrite through the Admin-SDK `.set()` fallback; spoofable `acknowledgedBy`/`acknowledgedAt`/`urgencyWeight` in PATCH; missing escalation audit on the primary path; committed test passwords.

## 9. Anonymous emergency access (added after the first handover; verified from code)

- `ensureEmergencyUser()` in `lib/firebase/auth.tsx`: waits for `auth.authStateReady()`, reuses an existing signed-in user, otherwise calls `signInAnonymously(auth)`. Anonymous users are **not** passed through `completeSignIn()`: no `/api/auth/role` call, no `users/{uid}` document, **no role claim**, never a responder role.
- Firebase Console (owner-reported): the Anonymous provider is enabled and **automatic cleanup of anonymous accounts is OFF**. `firebase.json` also lists `anonymous: true`.
- `components/landing/emergency-help-button.tsx` (shared by the landing navbar, hero and closing CTA): initialises auth via `ensureEmergencyUser()`, blocks `medical`/`rescue` claims with an alert (admins are not blocked; `RoleGate` on `/home` allows `victim` and `admin`), then routes to `/home`. It does **not** submit a report.
- `components/citizen/emergency-cta-card.tsx` and `quick-start-section.tsx` call `ensureEmergencyUser()` before `createReport(...)`, then `getCurrentLocation()` (rejects with a clear error instead of faking a location).
- Compatibility facts: the effective role of an anonymous user is `victim` (`normalizeRole(undefined)`); in rules `claimRole()` is `''`, so they are not responders; they can create and read only their own reports (`userId == request.auth.uid`); server routes accept their ID token (`verifyIdToken(token, true)`). T2 rules and the schema were designed and tested (emulator test written, see section 11) to keep this working.
- Known consequences: reports are owned by an anonymous uid, so a visitor who clears browser storage loses access to their history (no account linking is implemented); anonymous accounts accumulate (cleanup OFF); there is **no abuse control** yet beyond the rules' shape validation (App Check is T3; rate limiting is not planned).

## 10. T2 — Canonical schema: what the patch implements

### 10.1 Files
Created: `lib/constants/report.ts`, `lib/validation/report.ts`, `lib/types/escalation-log.ts`, `tests/schema/constants-rules-drift.test.ts`, `tests/schema/report-document.test.ts`, `tests/schema/report-mappers.test.ts`.
Modified: `lib/types/report.ts`, `lib/types/alert.ts`, `lib/server/report-security.ts`, `lib/firebase/firestore.ts`, `app/api/reports/route.ts`, `firestore.rules`, `firestore.indexes.json`, `components/citizen/emergency-cta-card.tsx`, `components/citizen/quick-start-section.tsx`, `components/rescue/incident-workspace.tsx`, `components/dashboard/incident-detail-panel.tsx`, `tests/firestore/firestore.rules.test.mjs`, this file.
Deliberately NOT modified: `auth.tsx`, `emergency-help-button.tsx` and the landing components, `server-auth.ts`, `app/api/auth/role/route.ts`, `app/api/reports/[id]/route.ts`, `app/api/alerts/route.ts` (T7), `lib/types/user.ts`, `scripts/*` (seed -> T8), `README.md`/`documentation.md` (no schema tables conflicted with the code), `tests/security/report-security.test.ts` (all 13 tests pass unchanged through the re-exports), `package.json`.

### 10.2 Shared constants — `lib/constants/report.ts` (no imports; browser/server/test safe)
Enumerations as `as const` arrays + derived types: `REPORT_CATEGORIES` (medical, water, shelter, missing_person, other), `REPORT_URGENCIES` (critical, high, normal), `REPORT_STATUSES` (received, in_progress, dispatched, resolved), `REPORT_DASHBOARDS` (medical, rescue), `REPORT_PROCESSORS` (on-device, cloud, manual). `URGENCY_WEIGHTS` (3/2/1) with `urgencyWeightOf`; `dashboardForCategory` (medical -> medical, everything else -> rescue); `REPORT_LIMITS` (description 1000, translatedDescription 1000, address 300, zone 100, reportedInjuries 500, accessConditions 500, note 500, resolutionNote 1000, unitName 80, peopleAffected 1..500); `REPORT_ID_PATTERN`, `LANGUAGE_PATTERN`; `NEW_REPORT_REQUIRED_KEYS` (27), `NEW_REPORT_OPTIONAL_KEYS` (`accessConditions`), `NEW_REPORT_CALLER_KEYS` (`createdAt`, `syncedAt`, `updatedAt`, `activityTrail`); `INITIAL_TRAIL` wording; `CITIZEN_PROCESSED_BY = "manual"`, `CITIZEN_CONFIDENCE_SCORE = null`; `ESCALATION_POLICY` (10/20/5 minutes, for T6).

### 10.3 Shared validation and builder — `lib/validation/report.ts` (browser-safe; no Firebase/Admin import)
- `cleanText`, `validateNewReport(body)` (moved from `report-security.ts`; `lib/server/report-security.ts` re-exports `validateNewReport`, `cleanText`, `REPORT_CATEGORIES`, `REPORT_URGENCIES`, `urgencyWeightOf`, `dashboardForCategory`, so T1 imports keep working).
- Behaviour changes vs T1: `translatedDescription` is `null` when absent (no longer a copy of `description`); `processedBy`/`confidenceScore` are no longer read from the input at all; `location.address`/`zone` are stored only when provided (no empty strings); `accessConditions` is kept (optional, <= 500 chars).
- `buildNewReportFields(validated, {reportId, userId})` builds every non-timestamp field: urgency weight and dashboard derived, status `received`, flags false/null, `mediaUrl` null, **`processedBy: "manual"`, `confidenceScore: null`**, `peopleAffected` (default 1), `reportedInjuries` (default null), and `accessConditions` only when provided. `buildInitialTrailEntry(...)` builds the single initial trail entry (client wording; the server fallback appends ` · Submitted via server fallback` to the note).

### 10.4 Client/server creation consistency
- Client `createReport` (`lib/firebase/firestore.ts`): validates with `validateNewReport`, builds with `buildNewReportFields`, adds `serverTimestamp()` x3 and the trail entry, then `await setDoc` (offline persistence unchanged; no second queue). On a Firestore rejection the existing fallback posts to `/api/reports` with only citizen-provided content (including the `reportId`, so a retry is idempotent). `CreateReportInput` **no longer has** `processedBy`, `confidenceScore`, `status`, `urgencyWeight`, `assignedDashboard` or `mediaUrl`; it gained optional `accessConditions`.
- Server fallback `POST /api/reports`: same validator and builder, owner = token uid, `FieldValue.serverTimestamp()` x3, trail actorRole = `citizen` for `victim` (otherwise the caller's role, as before), `ref.create()` so nothing is overwritten. Unchanged: 20 KB cap, 200 `duplicate:true` for an own retry, 409 for someone else's id.
- The two anonymous-auth components only lost their `processedBy`/`confidenceScore` lines (now compile errors and fabricated provenance).

### 10.5 `accessConditions` (traced, preserved)
Used by: the rescue mapper (`mapReportToRescueIncident`, shown in `incident-workspace.tsx`), the seed data (two documents), mock data in `lib/types/rescue.ts`, and the T1 server fallback (which accepted and stored it). No current form collects it and the T1 rules did not allow it on the client path (so the two paths were inconsistent). Decision: it is a meaningful optional field, so it is kept in the canonical schema as an optional key on both paths (client writes it only when provided; rules allow it as an optional string/null <= 500 chars). Nothing was removed.

### 10.6 Types
- `lib/types/report.ts`: enums are re-exported from the constants; `ReportProcessor` now includes `"manual"`; `confidenceScore: number | null`; added `processedAt?`; documented `escalationLevel?`, `accessConditions?`. `peopleAffected` and `reportedInjuries` stay optional on the **read** model (legacy/seed documents may lack them); the write model always sets them.
- `lib/types/escalation-log.ts` (new): `EscalationLogEntry` (`logId, reportId, triggeredAt, type auto|manual, reason, previousUrgency, newUrgency, actor, actorName, actorRole`); `planReportAction`'s `escalationLog` type is derived from it (behaviour unchanged).
- `lib/types/alert.ts`: `ALERT_SEVERITIES`; `Alert` now matches `POST /api/alerts`: `coordinates` and `radiusKm` nullable, `createdByName`, `active` required, optional `geoCells` (reserved for T7). The alerts route itself is untouched.
- `lib/types/user.ts`: **unchanged.** It already matches the canonical users schema (`userId, role, displayName, preferredLanguage, fcmToken, createdAt, lastActiveAt, email?`, plus a currently unwritten `phoneNumber?`); `geoCell` is deliberately left for T7. `UserProfile.role` remains a display mirror; stored role name stays `victim`.

### 10.7 Mappers (`lib/types/report.ts`) — truthful
Removed: the canned AI summaries ("Gemini Nano 4", "Cross-referenced against regional reports", "multi-source synthesis…"), the fake "On-device Gemini Nano" timeline actor, the invented "North District" zones, the "Medical triage indicated · Field verification pending" injuries text, and "Last verified via … sync". Added: `describeLocation` (never throws on missing/partial `location`), `describeProcessing` (states only what the document records), `NO_AI_SUMMARY_LABEL`, `ZONE_UNKNOWN_LABEL`. A stored `aiTriageSummary`/`aiTriageLabel` is passed through unchanged. Rescue `lastVerified` now reads `Report source: <processing description>`; the default triage label is `REPORTED <URGENCY>` (not "ESTIMATED"). Dashboard text changed: `incident-workspace.tsx` "AI triage · …" -> "Triage · …" (the Sparkles icon is unchanged), `incident-detail-panel.tsx` "AI triage / decision support" -> "Triage / decision support". Not changed (deferred to T5/T6): `acknowledgementOverdueBy: "Overdue"` when `escalated`, the "Verified Coordinator"/"· Reviewed" fallbacks, mock `INCIDENTS` fallbacks, demo timers in the escalation watches.

### 10.8 Firestore rules (repo copy; owner must redeploy — section 13)
- `isValidNewReport`: `processedBy == 'manual'`, `confidenceScore == null` (was: on-device|cloud and a number 0..1); `assignedDashboard` must equal `category == 'medical' ? 'medical' : 'rescue'` (was: any of the two); `accessConditions` allowed as an optional key (`hasOnly` includes it, `hasAll` does not) with a string/null <= 500 value check. Everything else (27 required keys, SOS => critical, weight consistency, `status == received`, `createdAt/syncedAt/updatedAt == request.time`, single citizen trail entry, bounds) is unchanged. Header comments document the provenance rule, the constants mirror and anonymous users.
- `users`, `alerts`, `resources`, `escalationLog` rules are unchanged.

### 10.9 Indexes (`firestore.indexes.json`; owner must deploy — section 13)
Deleted `(assignedDashboard ASC, urgency DESC, createdAt DESC)` (sorted alphabetically; no query uses `urgency` for ordering — verified by grepping every `orderBy`). Added `(category ASC, createdAt DESC)` for T6 dedupe. Kept `(assignedDashboard ASC, urgencyWeight DESC, createdAt DESC)` (medical/rescue queues, `GET /api/reports`), `(userId ASC, createdAt DESC)` (citizen history), `(status ASC, escalated ASC, createdAt ASC)` (T6 sweep). The `alerts.expiresAt` field override is unchanged. **Whether the live project actually has the old indexes was never inspected.** T6 note: Firestore `== null` does not match a field that is absent, so the sweep/dedupe must treat absent `processedAt` / `escalationLevel` as "not processed / level 0" (query by `createdAt` and filter in code, or write explicit nulls from the server).

## 11. Commands and tests

### Verification of the T2 patch — executed by the agent (scratch Linux clone of `main@f998cd7` + patch, `npm ci`)
- `npx tsc --noEmit`: exit 0.
- `npx --yes tsx --test tests/security/*.test.ts tests/schema/*.test.ts`: **39 tests, 39 pass, 0 fail** (13 existing T1 tests unchanged + 26 new T2 tests: 6 drift, 12 document/builder, 8 mapper).
- Mutation checks of the drift test (temporarily widening `processedBy`, adding an extra allowed key, changing the description limit, re-adding an `urgency` index): each was caught; the files were restored and the suite is green.
- `npx eslint .`: 34 errors / 10 warnings — **identical to the baseline of `main@f998cd7`** (the handover's earlier "35/9" was from before the anonymous-auth commit). Per-file counts for the four edited files that have findings are unchanged (all pre-existing).
- `npx next build` with dummy `NEXT_PUBLIC_FIREBASE_*` env: succeeded; routes `/`, `/dashboard`, `/home`, `/login`, `/rescue`, `/api/alerts`, `/api/auth/role`, `/api/reports`, `/api/reports/[id]`.
- `git diff --check`: clean. `node --check tests/firestore/firestore.rules.test.mjs`: syntax OK.

### NOT executed by the agent (the sandbox cannot do it)
- **The Firestore rules emulator suite** (`tests/firestore/firestore.rules.test.mjs`, now 29 tests: the 22 existing ones, with the shared fixture changed to `processedBy: "manual"`, `confidenceScore: null`, plus 7 new cases). The agent installed `firebase-tools` but the emulator JAR download (`storage.googleapis.com`) is blocked in the sandbox, so **the updated rules and the new rules tests are UNTESTED by any agent.** The owner must run it (command below) before deploying the rules.
- Live deployed rules/indexes inspection, authenticated API flows against real Firebase, browser/offline behaviour, anonymous sign-in against the real project, Vercel Preview/Production behaviour after T2.

### Rules emulator command (PowerShell, from the repo root; needs Java; downloads `firebase-tools` on demand, no repo change)
```powershell
npx --yes firebase-tools emulators:exec --only firestore --project demo-rapidaid-rules --config firebase.rules-test.json "node --test tests/firestore/firestore.rules.test.mjs"
```
The test file connects to `127.0.0.1:8080` (the port in `firebase.rules-test.json`).

### Verification of the T3 patch — executed by the agent (scratch Linux clone of `main@4cf75f0`, `npm ci`, 2026-11-25)
- `npx tsc --noEmit` — exit 0 (baseline also 0).
- `npx --yes tsx --test tests/ai/*.test.ts tests/security/*.test.ts tests/schema/*.test.ts` — **84/84 pass** (the 39 existing tests + 45 new T3 tests: schema 15, App Check 4, classifier 21, provenance guard 5).
- `npx eslint .` — **29 errors, 10 warnings** (baseline 34/10; the 5 fewer errors come from deleting `lib/firebase/ai.ts`; zero findings in any new T3 file).
- `npx next build` (dummy public Firebase env) — success; `/ai-check` is prerendered; 12 routes.
- `git diff --check` — clean.
- Baseline reproduced first on the untouched clone: tsc 0, 39/39, ESLint 34/10.

### NOT executed by the agent (T3)
- **Firestore rules emulator (29 tests):** the sandbox cannot download the emulator JAR (host blocked; retried in T3). Rules and indexes are untouched by T3, so the drift test (part of the 39) still guards them; the owner may re-run the command below as a harmless confirmation.
- **Every live check:** real Gemini/Firebase AI Logic calls, App Check token exchange, reCAPTCHA Enterprise, Chrome's on-device model, Vercel deployment. These need the owner's console setup (15.8) and the manual checklist (15.7).


### General verification loop for every iteration
`npm ci` -> `npx tsc --noEmit` -> `npx eslint .` (current baseline: **10 errors / 10 warnings**, unchanged by T6; must not exceed it, do not add findings) -> `npm run build` (dummy `NEXT_PUBLIC_FIREBASE_*` env if needed) -> `npx --yes tsx --test tests/ai/*.test.ts tests/security/*.test.ts tests/schema/*.test.ts tests/citizen/*.test.ts` (112 tests after T4) plus any new tests -> the rules emulator command whenever `firestore.rules` changes -> `git diff --check`. Report honestly what was NOT run.

## 12. Remaining issues and known limitations

- **T2 rollout is finished (owner-confirmed).** The transition risk for reports queued offline by an older bundle (section 13) is historical for any browser that has since synced.
- The deployed rules/indexes/claims/App Check state/billing plan were never inspected by an agent.
- `processedBy` of existing/seed documents may still be `on-device`/`cloud` (legacy); mappers tolerate it, and describe it only as "as recorded on the report".
- Old test-account passwords remain in the public Git history (section 5). The owner has changed them (owner-confirmed 2026-12-30), and history is deliberately not rewritten.
- **T5 resolved** the former mock dashboards: mock `INCIDENTS`/teams/role views, fake stats/activity, optimistic "success" on rejected actions, CSS mock maps and demo timers are gone (section 20). Remaining responder limits are in 20.7 (no roster, no notifications, inert nav/search, no recovery of stale cache on sign-out, summaries deferred, acknowledgement/escalation automation is T6).
- **T7 resolved** the public `GET /api/alerts` leak of `createdBy`/`createdByName`, the caller-supplied `alertId`/`active`, the missing alert UI and the missing citizen feed (section 22). Still open: no push (M5 deferred), see 22.9.
- No server-side rate limiting; anonymous report creation is unauthenticated spam-capable beyond the rules' shape checks. **T3 adds App Check for AI Logic only** (enforcement is a console step, 15.8); App Check is deliberately NOT enforced for Firestore/Auth (it would break anonymous SOS and offline writes).
- **T4 limits:** see 16.5 (session-only failure tracking, no recovery of a write the server rejects after a reload, anonymous sign-in needs one online visit, OSM tiles need a connection, no map download for offline).
- FCM (deferred, M5 excluded from T7): `requestPushPermission` is never called, no VAPID key in `.env.example`, a single `fcmToken` per user, and the service worker pins Firebase 10.13 compat while the app uses 13.3. T7 changed none of this (guarded by hash pins in `tests/t7/guards.test.ts`). *(2026-12-30: that worker also fails to start because its config has no `apiKey`; see 24.3.)*
- Seed data uses the legacy schema (numeric `confidenceScore`, `on-device`/`cloud`); the script is intentionally unsafe to run on production (T8). *(Resolved in T8, section 23.6.)*
- Docs vs code drift: README/documentation claim Gemini Nano 4, Leaflet, shadcn, Framer Motion, next-pwa, Remote Config (T8). The handoff doc's AI function signatures differ from the code. T3 corrected the setup/App Check/AI text in README and documentation.md only where it was wrong or contradicted the free-tier rule; the broader cleanup remains T8. **Resolved in T8 (section 23.7):** the README/documentation claims about shadcn/ui, Framer Motion, next-pwa, Remote Config, Gemini Nano 4, voice notes, AI summaries and AI processing badges were corrected.
- **T3 limits to remember:** on-device Gemini Nano accepts only a few Latin-script languages (declared as English here); Bengali/Hindi/any non-Latin text is routed to cloud deterministically. On-device needs desktop Chrome with enough disk/GPU/RAM and a user-gesture download; phones get cloud or manual only. Confidence is model-estimated and uncalibrated. Free-tier quotas for `gemini-3.5-flash-lite` and Google's free-tier data-use terms were not verifiable; assume report text sent to the cloud on the free tier may be used by Google to improve its products (verify) and keep demo data simulated.
- Cosmetic: `tests/firestore/firestore.rules.test.mjs` and `firebase.rules-test.json` start with a UTF-8 BOM (left as is).
- The hackathon submission deadline was never verified — the owner should check Devpost. *(Closed 2026-12-30: hackathon judging has ended.)*

- **T6 limits:** see 21.8 (external scheduler dependence, no real-time guarantee, index required, unverified production behaviour, legacy reports older than 24 h are not deduplicated).

## 13. T2 manual rollout — DONE (owner-confirmed 2026-11-25); kept for history

> The owner completed these steps: code on Vercel, rules and indexes deployed, production smoke test passed. Do not repeat them. The text below is the original procedure.

1. Apply the patch on a branch, run the verification loop (section 11) **including the rules emulator command**, merge via the normal Git workflow.
2. **Order:** deploy the code (Vercel) first, then publish the new `firestore.rules`, then the indexes. Reason: new code sends `processedBy: "manual"` / `confidenceScore: null`, which the *old* rules reject (the server fallback would still save the report); old code sends `"cloud"`/`"on-device"`, which the *new* rules reject. Keep the gap between the code deploy and the rules publish short.
3. **Transition risk:** a report written offline by an OLD bundle and still queued in a browser's IndexedDB would be rejected by the new rules when it syncs (the Firestore SDK drops rejected writes). Test with a clean browser profile; accept or manage this for the demo.
4. Indexes: first compare Firestore -> Indexes in the console with `firestore.indexes.json` (the live state was never inspected). `firebase deploy --only firestore:indexes` normally asks before deleting an index that is not in the file (not verified here); the `urgency DESC` index is the unused one. New indexes take a few minutes to build.
5. Smoke test after deploy: anonymous SOS from the landing page; quick-start report; a medic/rescue acknowledge; confirm the stored document has `processedBy: "manual"`, `confidenceScore: null`.

## 14. Implementation roadmap

> **Historical plan.** T1-T8 are now completed and merged; the current roadmap is section 24.

### Five-day plan (dependency-ordered; prioritise working end-to-end features over extras)
- **Day 1 — Security foundation:** T1 security lockdown (done) and T2 canonical schema (done).
- **Day 2 — Report intake:** T3 App Check and hybrid AI module (done), then T4 report intake UI (done in a patch: text form, non-blocking `submitReport`, truthful badges, Leaflet picker, optional AI).
- **Day 3 — Responder side:** T5 actions via server routes, remove mock fallbacks and surface errors, queue limits, shared responder map (done in a patch; on-demand summaries deferred).
- **Day 4 — Automation:** T6 process (dedupe) and escalation route/log, real Escalation Watch; start of T8 (service worker for the app shell).
- **Day 5 — Alerts and polish/buffer:** T7 alert form and feed, optional FCM; T8 seed and docs alignment, end-to-end test in desktop Chrome with Nano plus offline mode, demo script. Day 5 is also the buffer.
- **If days run short, cut in this order:** 1. FCM push. 2. Voice note. 3. PWA shell polish. 4. Summaries beyond critical reports.
- *(Calendar days are indicative; the hackathon deadline was not verified.)*
- Phase sequence: T1 Security lockdown (complete) -> T2 Canonical schema (complete) -> T3 Hybrid AI and App Check (complete) -> T4 Report intake UI (implemented in a patch) -> T5 Responder actions and dashboards (complete) -> **T6 Process and escalation (implemented in a patch)** -> T7 Alerts (next) -> T8 Offline shell and docs.

### Iterations — one prompt and one patch each
**T1 — Security lockdown** — *Completed (section 7).*
**T2 — Canonical schema** — *Completed, merged, deployed, smoke-tested (section 13).*
**T3 — Hybrid AI and App Check** — *Completed, merged, configured, verified in production (section 15).*
**T4 — Report intake UI** — *Implemented in a patch (2026-11-27); record in section 16; completed after the owner applies, verifies and merges it. Delivered: full free-text form, Leaflet location picker, optional per-field AI confirmation, non-blocking `submitReport`, real pending/synced/failed states, SOS/Quick Start made non-blocking with unchanged payloads.*
**T5 — Responder actions and dashboards** — *Implemented in a patch (2026-11-28); record in section 20; completed after the owner applies, verifies and merges it. Delivered: real data only, honest loading/empty/error/offline states, server-rejection feedback in every dialog, `limit(100)` with a truncation notice, one shared read-only Leaflet map, truthful labels and derived panels. Deferred by decision: on-demand AI summaries (20.5). NOT done by design: dedupe/filtering of duplicates (T6).*
**T6 — Process and escalation** — *Completed (merged into `main`, deployed, production cron sweep verified; owner-confirmed 2026-11-29); record in section 21. Delivered: server-side duplicate processing (watermark, lease, transactions, human review), automatic escalation with `escalationLog`, `POST /api/system/sweep`, duplicate review route and UI, grouped queues, real Escalation Watch, dashboard backup trigger, one new index.*
**T7 — Alerts** — *Completed (merged through PR #10, deployed, production-tested; owner-confirmed); record in section 22. Delivered: shared constants/geo/validation, server plan + allowlist projection + Admin adapter, `POST`/`GET` rewrite and `PATCH /api/alerts/[id]` cancellation, public/private data split (`alerts` vs `alertAudit`), `geoCells`, citizen feed and bell, responder panel and create dialog. M5 (FCM/push) was explicitly excluded and is deferred.*
**T8 — Offline shell and documentation** — *Completed and merged (PR #11, `08840e1`); production deployment unconfirmed; record in section 23. Delivered: manifest and icons, fail-safe offline-shell service worker (no new package), `/sw.js` no-cache header, seed script rewritten to the canonical schemas (create-only, development projects only), README/documentation corrections, `DEMO_CHECKLIST.md`, `POST_T8_HANDOFF.md`, new tests. No push, no rules/index/config change.*

## 15. T3 — Hybrid AI and App Check: what the patch implements

> **Status update (2026-11-27): T3 is completed and merged; its external configuration was done and the hybrid AI was verified in production (owner-confirmed).** Sections 15.7-15.8 are kept as the historical checklist.

### 15.1 Objective and result
A client-side, **advisory-only** classifier for free-text reports using Firebase AI Logic hybrid inference (on-device Gemini Nano first, Gemini Developer API free tier as fallback), App Check for the cloud path, strict validation of model output against the T2 enums, and an admin-only diagnostics page. It writes **nothing** to Firestore and cannot set `processedBy`/`confidenceScore` (a source-scan test enforces this). The T4 form will consume it.

### 15.2 Files (baseline `main@4cf75f0`)
| Action | File | Responsibility |
|---|---|---|
| new | `lib/constants/ai.ts` | No-import constants: default model, `resolveModelName`, 0.8 retry threshold, timeouts (10 s attempt / 15 s overall), 3 s cooldown, input cap (mirrors `REPORT_LIMITS`), disclaimer and notice strings. |
| new | `lib/ai/types.ts` | `AiSuggestion`, `ClassifyOutcome`, failure codes + neutral messages, `OnDeviceAvailability`, `UrgencyChange`. |
| new | `lib/ai/schema.ts` | Pure/SDK-free: one JSON Schema (used by Chrome `responseConstraint` and cloud `responseJsonSchema`), prompt builder, `parseAiResponse` (strict, unknown keys dropped), `needsCloudInference` (script routing), `explicitCountAppearsInText`, `mapInferenceSource`, `urgencyChange`. |
| new | `lib/ai/classify-report.ts` | The only module that imports `firebase/ai` (lazily): `createClassifier(runtime)` (testable seam), `classifyReportText`, `prepareOnDeviceModel`, `cancelClassification`, `getOnDeviceAvailability`, `preloadAiSdk`, `mapAiError`. |
| new | `lib/firebase/app-check.ts` | `ensureAppCheck()` (lazy, idempotent, never throws), `resolveAppCheckMode`, `describeAppCheckConfig`. No static import of `config.ts`. |
| new | `components/ai/ai-check-panel.tsx`, `app/ai-check/page.tsx`, `app/ai-check/layout.tsx` | Temporary admin-only diagnostics (`RoleGate allowedRoles={["admin"]}`, `noindex`). |
| new | `tests/ai/schema.test.ts`, `app-check.test.ts`, `classify-report.test.ts`, `provenance-guard.test.ts` | 45 tests, SDK mocked, no network. |
| modified | `.env.example`, `README.md`, `documentation.md`, this file | Config and docs only. |
| deleted | `lib/firebase/ai.ts` | Was imported nowhere; legacy `window.ai` path, no validation, 5 ESLint `any` errors. |
| untouched | `firestore.rules`, `firestore.indexes.json`, `lib/constants/report.ts`, `lib/validation/report.ts`, `lib/firebase/{config,auth,firestore}.ts`, API routes, `package.json` | T2 and the rest stay closed. No dependency added or upgraded. |

### 15.3 Request architecture
- `getAI(app, { backend: new GoogleAIBackend() })` (Gemini Developer API, Spark-compatible, no API key). Standard App Check tokens (decision D1/App Check, section 3).
- Three model kinds from the same configuration: `hybrid` (`PREFER_ON_DEVICE`), `on-device` (`ONLY_ON_DEVICE`, used when cloud is not allowed), `cloud` (`ONLY_IN_CLOUD`). Cloud config: `responseMimeType: application/json`, `responseJsonSchema`, temperature 0.1, 1024 max output tokens, SDK timeout 10 s. On-device config: text-only English `expectedInputs/Outputs` (avoids the multimodal Chrome flag) and `responseConstraint`.
- **One prompt string, no `systemInstruction`** (the on-device adapter ignores it). Report text is delimited, marker-injection stripped, and declared untrusted.
- **Language routing (deterministic):** any character outside Latin/Common/Inherited scripts (Bengali, Hindi, Arabic, Japanese, ...) goes straight to cloud. Latin-script text, including transliterated Bengali/Hindi, may run on-device; the low-confidence retry covers poor results.
- **Flow:** ensure App Check -> pick kind (cloud-only if non-Latin; `hybrid` if online and App Check ready; else `on-device` only, so **no cloud request is ever attempted without App Check or while offline**) -> parse/validate -> if on-device and confidence < 0.8 and cloud allowed, retry once in cloud (a failed retry keeps the on-device answer flagged `lowConfidence`). A hybrid failure of kind `invalid-output`/`ai-unavailable` is retried once in cloud; 401/403/429 and timeouts are never retried.
- **Source** comes only from the SDK `inferenceSource` (`on_device` -> `on-device`, `in_cloud` -> `cloud`); a missing/unknown source is a failure, never a guess. The badge is transient and never stored.
- **Timeouts/cancel:** cloud calls get an `AbortSignal`; on-device calls are raced against the timeout (the SDK does not abort them) and late results are discarded by a generation counter. One request in flight; a newer request supersedes the older; 3 s cooldown against double taps (courtesy only, **not** a security control).
- **Failure codes** (neutral messages, manual pickers always still work): `empty-input`, `cooldown`, `offline`, `ai-unavailable`, `access-denied` (401/403), `rate-limited` (429), `timeout`, `invalid-output`, `cancelled`. HTTP failures arrive from the SDK as `fetch-error` with `customErrorData.status` (verified in source).

### 15.4 Safety rules implemented (and required of T4)
1. **No invented headcounts:** the schema field is `peopleAffectedStated` (0 = not stated). The parser keeps it only if the number really appears in the report text (digits in Latin/Bengali/Devanagari/Arabic-Indic scripts, or an English number word up to twenty); otherwise `null`. This is a plausibility guard, not proof; the person still confirms. There is deliberately **no injuries field**: AI never estimates injuries.
2. **Urgency is never silently lowered:** `urgencyChange(current, suggested)` returns `none-selected | same | raise | lower`. A `lower` result must not be applied without a separate, deliberate confirmation (the diagnostics page demonstrates the warning).
3. **AI never runs for one-tap SOS** (no text; urgency fixed at critical). The module has no SOS entry point; T4 must not add one.
4. **Every suggestion needs explicit confirmation;** nothing is saved by the module. The source badge is transient; never claim AI processed a report the person confirmed manually (the report is `manual`).
5. Disclaimer kept: "Not a diagnosis. Authorized human review required." (`AI_DISCLAIMER`).
6. Only the description text is sent (no uid, name, email, location); report text is never logged; error logging uses codes only.

### 15.5 App Check design and ordering
- **Ordering is verified in the SDK:** `AIService` captures the App Check instance once at `getAI()` creation, so `ensureAppCheck()` runs before the first `getAI()` (inside the runtime's model factory). Initialisation is **lazy** (first AI use), so the landing page, anonymous SOS and offline writes never depend on the reCAPTCHA script. Firestore/Auth are created earlier in `config.ts` and are unchanged; they do not require App Check (not enforced), so offline writes, Auth and SOS are unaffected.
- `resolveAppCheckMode`: localhost/127.0.0.1/[::1] in a **non-production build** -> debug provider (`FIREBASE_APPCHECK_DEBUG_TOKEN = true`, token printed once in the DevTools console); otherwise reCAPTCHA Enterprise **only if** `NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY` is set; else App Check stays off and cloud calls are refused. A production build served on localhost (`next start`) uses the site key and will fail on localhost by design.
- The installed App Check 0.13.1 has no `DebugProvider` export (newer docs snippets use one), so the supported flag is used; no upgrade.
- Enforcement is a **console** setting for "Firebase AI Logic" only. **Never enforce App Check for Firestore or Authentication.**

### 15.6 Environment variables
| Variable | Local `.env.local` | Vercel | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_GEMINI_MODEL` | optional | optional | Default `gemini-3.5-flash-lite`; shape-validated (`gemini-...`), invalid falls back to the default. |
| `NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY` | leave empty (debug provider) | Production (and only environments whose domain is allowed on the key) | reCAPTCHA Enterprise **site** key, public by design. Not a Gemini key. |

`NEXT_PUBLIC_*` values are inlined at build time: **redeploy Vercel after adding or changing them.** No secrets, no server variables, no Gemini API key.

### 15.7 T3 verification checklist
**Agent-executed:** section 11 (tsc, 84/84 unit tests, ESLint 29/10, build, diff check).
**Owner, after applying the patch (PowerShell, repo root):**
```powershell
npx tsc --noEmit
npx --yes tsx --test tests/ai/*.test.ts tests/security/*.test.ts tests/schema/*.test.ts
npx eslint .
npm run build
git diff --check
```
Expected: tsc silent; **84 tests pass**; ESLint at most 34 errors / 10 warnings (the patch gives 29/10); build succeeds and lists `/ai-check`. Optionally re-run the rules emulator command (section 11); rules are unchanged.
**Manual (owner; record exactly what was and was not exercised):**
- [ ] Localhost (`npm run dev`), sign in as the **admin** test account, open `/ai-check`, type a sentence and click *Get AI suggestion* once. App Check initialises lazily on that first request, so the debug token is printed in the DevTools console only then; copy and register it (15.8 step 4), then run again (the first cloud attempt fails with `access-denied` until it is registered). A non-admin account must not see the page.
- [ ] English text: a suggestion appears with a source badge. Note the Chrome version and whether the source says on-device or cloud.
- [ ] A Bengali and a Hindi sentence: source must be **cloud**.
- [ ] "5 people are trapped" gives people stated = 5; "several people" gives not stated.
- [ ] Choose urgency "critical" and test a mild text: if AI suggests lower, the warning appears and nothing is applied.
- [ ] DevTools -> Network -> Offline: neutral failure message (or on-device result for Latin text); the rest of the app still works. SOS from the landing page still works offline/online.
- [ ] Production (after 15.8): same on the Vercel domain; App Check metrics show verified requests.
- [ ] A phone: cloud or manual only (Chrome on-device is desktop-only per the docs).
- [ ] Confirm no new document is created in Firestore by `/ai-check`, and the next real report is still `processedBy: "manual"`.

### 15.8 Remaining Firebase Console / local / Vercel steps (owner; none was done by the agent)
1. **AI Logic:** Firebase Console -> AI Services -> AI Logic: confirm setup was completed with the **Gemini Developer API** and the Firebase AI Logic and Gemini Developer APIs are enabled; project stays on **Spark** (no billing account).
2. **reCAPTCHA Enterprise key:** Google Cloud: enable the reCAPTCHA Enterprise API; create a **Website**, score-based key for the **production domain only** (e.g. `rapid-aid-two.vercel.app`). Never add `localhost`; never add bare `vercel.app`.
3. **Register the web app** in Firebase Console -> App Check -> Apps with the **reCAPTCHA Enterprise** provider and that key.
4. **Debug token (localhost):** run the dev server, open `/ai-check` as admin, click *Get AI suggestion* once (App Check starts lazily on first use), copy the token logged in the console, add it in App Check -> Manage debug tokens. Keep it private and uncommitted.
5. **API key restrictions:** Google Cloud -> APIs & Services -> Credentials: if the browser API key has an API allow-list, it must include the **Firebase AI Logic API** and the **Firebase App Check API**. (Current state was never inspected; a 403 `access-denied` is the symptom.)
6. **Vercel:** add `NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY` for Production, redeploy. Preview deployments (random domains) get no App Check token, so there AI is on-device/manual only unless you add that exact preview domain to the key.
7. **Enforcement:** App Check -> APIs: the docs say AI Logic enforcement is mandatory from 2 Nov 2026 and may already be on; keep it on and confirm *verified* requests after deployment. **Do NOT enforce Cloud Firestore or Authentication.**
8. **Model quota:** check the free-tier limits for `gemini-3.5-flash-lite` in Google AI Studio (not verifiable by the agent).
9. Optional later: "authenticated-users mode" (project-wide; anonymous users count as authenticated); limited-use tokens/replay protection (consumes a reCAPTCHA assessment per request). Not part of T3.

Deployment order: merge/apply patch -> console steps 1-5 (safe before deploy: nothing calls AI yet) -> add Vercel variable and deploy -> verify (15.7) -> confirm enforcement (step 7). No rules or index deploy is needed, so there is no offline-queue transition risk.

### 15.9 Free tier, costs and unverified items
- Compatible and free: Spark, Gemini Developer API free tier (no billing account linked), App Check with reCAPTCHA Enterprise (free up to 10,000 assessments per month without billing, per Google's documentation as read in T3), client-side Firebase AI Logic. Nothing in T3 requires Blaze, Cloud Functions, a paid model, Cloud Storage or a Gemini key. Linking billing would end the free tier: do not.
- **Not verifiable by the agent (re-check):** current free-tier requests-per-minute/day for `gemini-3.5-flash-lite` (a third-party blog suggested 15 RPM / 500 RPD; unofficial); Google's free-tier data-use terms for submitted content; the exact Chrome version/hardware requirements (the docs read in T3 said desktop Chrome with about 22 GB free disk and a GPU with more than 4 GB VRAM or a CPU with 16 GB RAM; flags may be needed on some versions); whether older 3.x Flash models are being retired (the docs flagged it). `firebase.google.com` blocked automated fetching, so official pages were read through search excerpts plus the installed SDK typings and source.
- 429s are handled and never retried in a loop; the per-user rate limit is Firebase's default (not changed).

### 15.10 Corrections made to earlier assumptions
App Check provider = reCAPTCHA Enterprise; model default replaced (old default is not on the structured-output list); the on-device adapter ignores `systemInstruction` and does not abort; a runtime on-device failure does not auto-fall-back in `PREFER_ON_DEVICE`; Chrome's on-device model does not accept Bengali/Hindi; HTTP errors surface as `fetch-error` + status.


## 15A. T3 planning handover (HISTORICAL — written before implementation; superseded where section 15 or its corrections say otherwise)

> **Superseded points:** (1) provenance decision D1 is resolved as Option A (section 3); (2) the App Check provider is reCAPTCHA **Enterprise**, not v3; (3) the model is `gemini-3.5-flash-lite`, not `gemini-3.5-flash`/`gemini-3.5-pro`; (4) `lib/firebase/ai.ts` is deleted; (5) the "T3 is PLANNING ONLY" banner below is no longer current. Everything else is kept as the record of what was verified before coding.

> **T3 is PLANNING ONLY until the owner approves your plan. Do not write T3 code first.** The items below record what is verified and what is open, so you do not need to repeat earlier investigations.

### 15.1 Objective and scope
Implement Firebase AI Logic hybrid inference (on-device Gemini Nano via Chrome's built-in model with cloud Gemini as fallback) so that the citizen intake can obtain an **advisory** classification of a free-text report: category, urgency, language, optional translation, people-affected estimate and a confidence value, via one structured-output call. App Check (reCAPTCHA provider; debug token on localhost) is part of T3 because Firebase AI Logic cloud calls are enforced by App Check per the official page (audit reading, not re-verified). Manual category/urgency pickers must remain the offline / no-Nano / failure fallback. **Out of scope:** the report form UI and non-blocking submit (T4), responder dashboards/summaries (T5), dedupe/escalation (T6), alerts (T7).

### 15.2 What exists today (verified in the current source)
- `lib/firebase/ai.ts` (about 8 KB) is **imported nowhere** (grep). It uses `getAI(app, { backend: new GoogleAIBackend() })`, `getGenerativeModel` for cloud (`getCloudGeminiModel`), `DEFAULT_GEMINI_MODEL = process.env.NEXT_PUBLIC_GEMINI_MODEL || "gemini-3.5-flash"`, `SUPPORTED_GEMINI_MODELS = ["gemini-3.5-flash","gemini-3.5-pro"]`, and a **legacy** on-device path through `window.ai.languageModel` (`checkOnDeviceNanoAvailability`, `executeAIInference`, `executeJsonInference` which strips code fences and `JSON.parse`s with no schema). That legacy path does **not** use the official `InferenceMode`; `executeAIInference` labels `source` by which branch ran inside the app, not by the SDK. Treat it as replaceable; preserve nothing that contradicts the approach below.
- `.env.example` already has `NEXT_PUBLIC_GEMINI_MODEL=gemini-3.5-flash`. No App Check code exists anywhere. `lib/firebase/config.ts` exports `app`, `auth`, `db` (persistent multi-tab cache) and messaging helpers; `app` is the object to hand to `getAI` and `initializeAppCheck`.
- Verified in the installed SDK typings (`firebase` 13.3.0 / `@firebase/ai` 3.1.0): `getGenerativeModel(ai, ModelParams | HybridParams)`; `HybridParams = { mode: InferenceMode; onDeviceParams?; inCloudParams? }`; `InferenceMode.PREFER_ON_DEVICE = "prefer_on_device"`, `ONLY_ON_DEVICE`; `GenerativeModel.initializeDeviceModel(onDownloadProgress?)`; the response exposes `inferenceSource?: InferenceSource` where `InferenceSource.ON_DEVICE = "on_device"` and `IN_CLOUD = "in_cloud"` (**note the underscores: they differ from the report enum values `on-device` / `cloud`; map explicitly**). `firebase/app-check` exports `initializeAppCheck`, `ReCaptchaV3Provider`, `ReCaptchaEnterpriseProvider`. Verify against the official Firebase docs before relying on any of it (model identifiers, quotas, Chrome versions, App Check enforcement, exact `onDeviceParams` / structured-output options were not read in full).
- Report-side readiness from T2: `processedBy` enum already includes `on-device` | `cloud` | `manual`; `confidenceScore: number | null`; `processedAt?`; `aiTriageSummary?`/`aiTriageLabel?` exist on the type and are passed through by the mappers unchanged; the mappers no longer fabricate AI text.

### 15.3 Integration architecture (Spark-compatible)
- Firebase AI Logic is a **client SDK** feature (browser, `GoogleAIBackend` = Gemini Developer API free tier). There is no server-side Firebase AI Logic call in this architecture, and **no Cloud Functions** (Spark). Privileged server routes (Admin SDK on Vercel) must not call the browser SDK.
- New module(s) under `lib/ai/` (e.g. `classify.ts`) wrapping the SDK, plus App Check initialisation near `config.ts`; keep the client hybrid path separate from privileged server operations. Never place Admin credentials or non-`NEXT_PUBLIC_` secrets in browser code.

### 15.4 Data flow (current, and where T3 plugs in)
1. Citizen (signed-in or anonymous, section 9) enters or selects report details on `/home`.
2. **T3 step (client, advisory, optional, non-blocking):** run the hybrid classification on the text; show suggestions the person can accept or override; the manual pickers always work.
3. Client `createReport` (T2) validates with the shared validator, builds the document (`processedBy: "manual"`, `confidenceScore: null`) and writes with Firestore persistence (works offline); on rejection it falls back to `POST /api/reports`.
4. Rules accept only the exact shape; responders see the report in their queue via the dashboard listeners; responders act via `PATCH /api/reports/[id]`.
Where AI output is stored, and who may write it, is **open decision D1** (15.7).

### 15.5 Security and privacy requirements
- AI is advisory only: no autonomous medical decisions; suggestions are confirmed by a human; no promise that help is coming; always keep "Not a diagnosis. Authorized human review required."
- **No client-trusted AI results:** a browser can claim anything. T2's rules deliberately reject a citizen write that claims `on-device`/`cloud` or a confidence value. Do not loosen `processedBy == 'manual'` / `confidenceScore == null` to "make AI work".
- No fabricated provenance; derive the source from the SDK's `inferenceSource`, never from UI state or a model name string.
- Do not send private data beyond what is needed (description text only; no names, emails, uids, exact location unless justified); do not log report text; do not expose server operations; keep demo data simulated.

### 15.6 Offline behaviour
- On-device inference can run offline only where Chrome supports it (desktop Chrome 139+ per the audit reading; the model must already be downloaded; `initializeDeviceModel()` needs a user gesture; phones mostly get cloud or manual input — state this plainly). Cloud inference needs connectivity.
- A report submitted offline is created `manual` through the existing Firestore offline queue; **AI must never block or delay submission**. Post-sync enrichment (if the owner approves any) must **update the existing document by its `reportId`** through a trusted path and be guarded by a processed marker, so it can never create a second report; `reportId` is generated before the write, rules/`create()` prevent overwrites, and the server fallback is idempotent (200 `duplicate:true`). SOS reports are never merged or deduplicated.

### 15.7 Provenance (`processedBy`, `confidenceScore`, `processedAt`) — the key T3 decision
Truthful population rules (binding):
- Citizen direct writes: always `manual` / `null` (rules-enforced).
- `on-device` / `cloud` may be written **only by trusted Admin-SDK server code that itself ran, or can genuinely attest, the processing**. Client-reported inference is *advisory and unattested* and must not set these fields. `confidenceScore` is `null` unless a value comes from attested processing (0..1). `processedAt` is a server-set timestamp (absent/null until server processing completes); it is also T6's idempotency marker, so do not repurpose it for something else without a decision.
**Open decision D1 (needs owner approval, present options in your plan):** because the rules force `manual`, an AI-assisted citizen report needs a deliberate design. Options: (A) client suggestion only; the person confirms; the report stays `manual` and no AI provenance is stored (simplest, honest); (B) add an optional, clearly labelled **client-declared advisory block** (for example a map such as `aiAssist` with source from the SDK, a confidence and suggested values, labelled "declared by the submitting device, unverified") with a rules, builder, constants and test update, keeping `processedBy: "manual"`; (C) a server-side processing route that calls a model with a server-held key (this is **not** Firebase AI Logic, needs a new secret/service, and requires owner approval under the Spark/no-new-service rules); (D) responder-side on-demand summaries stored through a server route (belongs to T5). Recommendation for the plan: start with (A), consider (B) if the owner wants provenance badges.

### 15.8 Failure handling (define in the plan; minimum expectations)
AI unavailable, App Check failure, quota/429, offline, timeout (set an explicit client timeout, e.g. 8–10 s, to be justified), non-JSON or schema-invalid output, low confidence (< 0.8 -> retry once in cloud mode when online, per the approved design), or the user cancelling: show a neutral message, fall back to the manual pickers, never block submission, never claim AI processed the report, never store partial/unvalidated AI output. Validate every AI response against the shared enums (`REPORT_CATEGORIES`, `REPORT_URGENCIES`, `LANGUAGE_PATTERN`, limits in `REPORT_LIMITS`) before use; treat the output as untrusted input.

### 15.9 Spark restrictions: compatible vs needs approval
Compatible: Firebase AI Logic with the Gemini Developer API backend from the browser (free tier; re-verify quotas and current free-tier terms); Firebase App Check with reCAPTCHA (free; needs a reCAPTCHA site key and console registration = **owner action in the Firebase Console**); the debug token for localhost. **Requires approval or a plan change:** the Vertex AI backend (needs Blaze), Cloud Functions, any paid scheduler/service, Cloud Storage, a server-held Gemini key/new secret (option C), any new package, enforcing App Check in the console (owner action; could break existing clients until the code is deployed).

### 15.10 Prerequisites and dependencies
T2 applied, verified and merged (section 0); the updated rules/indexes deployed (section 13); decision D1; the owner's console steps for App Check (site key, debug token registration); verification of the official Firebase documentation for models, quotas, `InferenceMode`/`inferenceSource`, Chrome requirements and App Check enforcement; env vars (`NEXT_PUBLIC_GEMINI_MODEL`, a new public App Check site-key variable if needed; update `.env.example` only for what is genuinely required).

### 15.11 Files to inspect before planning
`AGENT_IMPLEMENTATION_CONTEXT.md` (this file), `AGENTS.md`, `package.json`, `.env.example`, `lib/firebase/ai.ts`, `lib/firebase/config.ts`, `lib/firebase/auth.tsx`, `lib/firebase/firestore.ts` (`createReport`), `lib/constants/report.ts`, `lib/validation/report.ts`, `lib/types/report.ts`, `firestore.rules`, `app/api/reports/route.ts`, `app/api/reports/[id]/route.ts`, `lib/firebase/server-auth.ts`, `components/citizen/emergency-cta-card.tsx`, `components/citizen/quick-start-section.tsx`, `app/(user)/home/page.tsx`, `components/landing/emergency-help-button.tsx`, `tests/schema/*`, `tests/security/*`, `tests/firestore/firestore.rules.test.mjs`, `node_modules/@firebase/ai/dist/ai-public.d.ts`, `node_modules/@firebase/app-check/dist/app-check-public.d.ts`, `node_modules/next/dist/docs/` (before touching Next code).

### 15.12 Testing requirements for T3
- Unit: parsing/validation of AI output against the shared enums (valid, invalid enum, extra fields, oversized text, non-JSON, code-fenced JSON), confidence thresholds and the retry decision, mapping `InferenceSource` (`on_device`/`in_cloud`) to the report enum, timeout and error paths, with the SDK mocked (no network in unit tests).
- Security: no code path lets a client write `on-device`/`cloud`/a confidence value to a report; the drift test and the rules emulator suite stay green (rerun the emulator command whenever rules change); AI text cannot reach privileged server routes unvalidated.
- Offline: DevTools Offline toggle — submit with AI unavailable; report still created and later synced exactly once; no duplicate.
- Manual (owner, desktop Chrome): on-device path with Nano where supported (record browser version), cloud fallback, App Check debug token on localhost, behaviour on a phone (cloud/manual only). Record exactly what was and was not exercised.
- General loop (section 11); ESLint must not exceed 34/10.

### 15.13 Implementation boundaries
T3 = AI module, App Check, provenance handling and its schema/rules/test consequences. T3 must **not** build the report form or SOS fixes (T4), change responder dashboards or summaries (T5), implement dedupe/escalation (T6), touch alerts (T7), alter authentication architecture or the anonymous flow, or add dependencies.

### 15.14 T3 workflow instructions (mandatory)
1. First read this entire file and inspect the current repository.
2. Verify the actual GitHub `main` commit and compare it with the supplied source ZIP; report differences and the commits since `f998cd7`.
3. **Verify that the T2 patch is actually applied** (for example `lib/constants/report.ts`, `lib/validation/report.ts`, `tests/schema/*` exist and `firestore.rules` contains `d.processedBy == 'manual'`) and that its tests pass; if not, stop and tell the owner. Do not assume T2 is implemented because this file says so. Ask the owner whether the updated rules/indexes were deployed.
4. Produce a detailed T3 implementation plan first: exact files, changes, dependencies, risks, tests, approval questions (including D1).
5. **Wait for the owner's explicit approval** before writing implementation code. After approval return **one consolidated unified diff patch** (including the re-created handover).
6. Never edit the owner's repository directly; never commit, push, merge or deploy without explicit permission.

## 16. T4 — Report intake UI: what the patch implements

### 16.1 Objective and result
Citizen `/home` now has: a **full free-text report form** with a **Leaflet location picker** and an **optional, confirm-first AI suggestion panel**; **offline-first, non-blocking submission** for the form, Quick Start and one-tap SOS; and **truthful synchronisation feedback** (header badge, status card, history rows, result cards) derived from Firestore snapshot metadata. No Firestore rules, indexes, schema, API routes, auth or Firebase configuration changed. No new env var. No Cloud Function, no paid service.

### 16.2 Files
**New**
- `lib/utils/submit-flow.ts` — Firebase-free `startSubmission` state machine (injected `write`/`fallback`/tracker); `settled` never rejects; fallback only after the direct write was REJECTED (never while pending offline).
- `lib/firebase/submission-tracker.ts` — in-memory observable tracker (`saved-locally | synced | failed`), keeps the validated input only for failed items so Retry reuses the same `reportId`. Singleton `submissionTracker`; `createSubmissionTracker()` for tests.
- `lib/hooks/use-submissions.ts` (`useSubmissions`, `useSubmission`), `lib/hooks/use-online-status.ts` (`navigator.onLine` hint, wording only).
- `lib/utils/report-sync.ts` — `summarizeSync` (checking / failed / offline-pending / offline-idle / sending / unconfirmed / all-sent), `displaySyncState`, `mergeFailedSubmissions`, `describeSubmission` wording.
- `lib/utils/location-math.ts` — `normalizeLatLng` (round to 6 decimals, wrap longitude, reject lat outside ±90), `parseCoordinateInput`, `formatCoordinates`.
- `components/citizen/report-form.tsx`, `ai-suggestion-panel.tsx`, `location-picker.tsx`, `leaflet-map.tsx`.
- `tests/citizen/{location-math,report-sync,submit-flow,mapper-sync-meta,ai-isolation}.test.ts` (28 tests).

**Modified**
- `lib/firebase/firestore.ts` — `createReport` split into shared `prepareReport` + `postReportToServer`; **`createReport` keeps its signature and behaviour** (awaits the backend, same fallback, throws the original Firestore error if both fail). New `submitReport(data, {kind})` (returns `{reportId, settled}` at once), `retrySubmission`, `retryFailedSubmissions`. `subscribeToUserRequests` now uses `includeMetadataChanges: true`, reads `docSnap.data({serverTimestamps: "estimate"})`, and passes an optional second callback argument `{fromCache, hasPendingWrites}` (existing callers unaffected; responder listeners untouched).
- `lib/types/report.ts` — `mapReportToCitizenRequest(report, meta?)`: with `meta` the sync state comes from Firestore (`hasPendingWrites` => "Pending sync"), without it the legacy `syncedAt` inference is unchanged; adds `syncedAtMs`. `lib/types/citizen-request.ts` — `SyncState` gains `"Failed"`; optional `syncedAtMs`, `failure`.
- `components/citizen/emergency-cta-card.tsx` (SOS: same payload, now `submitReport`; real `SyncStatusCard`; props `pendingCount`/`lastSyncedTime` replaced by `syncSummary`/`onRetryFailed`), `quick-start-section.tsx` (non-blocking, honest outcome, new "Add details & location" button via `onAddDetails`), `request-history-section.tsx` (no demo rows, real empty state, Failed rows with Retry, "Urgency" label, rewritten delivery note; the component no longer subscribes by itself), `request-status-pills.tsx` (`Pill` exported, Failed tone), `citizen-header.tsx` (real badge via `syncSummary`), `app/(user)/home/page.tsx` (computes the summary once and wires everything).
- `package.json`/`package-lock.json` (Leaflet + types only), `README.md`/`documentation.md` (maps/offline rows made truthful), this file.

**Deliberately untouched:** `firestore.rules`, `firestore.indexes.json`, `lib/constants/report.ts`, `lib/validation/report.ts`, `lib/ai/*`, `lib/firebase/{config,auth,app-check}.ts`, all `app/api/*`, responder dashboards, `/ai-check`, `.env.example`.

### 16.3 Architecture
**Submission.** `submitReport` -> `prepareReport` (same validator/builder as T2; throws synchronously on invalid input before anything is written or tracked) -> `startSubmission`: tracker `begin` -> `setDoc` (applied to the local Firestore cache immediately, queued in IndexedDB offline; its promise settles only on backend acknowledgement and is NOT awaited by the UI) -> on resolve `markSynced`; on rejection call `/api/reports` once (idempotent by `reportId`: own retry => 200 `duplicate: true`) -> success `markSynced`, failure `markFailed` (keeps the input). The UI returns at once with the new `reportId`.
**Truth model.** Two independent, both truthful sources: (1) the history list/badge/status card use Firestore snapshot metadata (`hasPendingWrites` per document, `fromCache` per snapshot); (2) the result cards of reports submitted in THIS session use the tracker (`saved-locally` while online reads "Sending…"; only `synced` reads "received"). "All sent" requires online + nothing pending + nothing failed + snapshot not from cache. Nothing says or implies a responder has seen or will act on a report. `navigator.onLine === false` is reliable; `true` is only a hint, so it affects wording only.
**Location.** `LocationPicker` = `LeafletMap` (dynamic, `ssr:false`, own chunk + CSS; not in the landing/login/home initial HTML) + "Use my location" (`getCurrentLocation`, click only) + typed latitude/longitude + optional landmark (becomes `location.address` only when typed; `zone` is never sent by the form). Pin is a `divIcon` with inline styles (no marker images). Longitude is wrapped (`latlng.wrap` equivalent) so the rules' ±180 limit is never violated. Tile errors (3 in a row) or `!navigator.onLine` show a notice; the form never depends on the map.
**AI.** `AiSuggestionPanel` calls `classifyReportText` only from the "Get AI suggestion (optional)" button; submit calls `cancelClassification()` and never waits for AI. Review card: transient source badge, low-confidence caution, `AI_SUGGESTION_NOTICE` + `AI_DISCLAIMER`, one **unchecked** checkbox per field, "Apply selected". Lowering urgency (`urgencyChange === "lower"`) shows a warning and needs its own differently-worded confirmation. `peopleAffectedStated` only when non-null. A translation is attached to `translatedDescription` only when confirmed, is editable/removable, and is dropped (not sent) if the description changes afterwards. Editing the description makes a shown suggestion stale (cannot be applied) and cancels a running request. After apply the values are ordinary editable fields; nothing about AI is stored.
**SOS.** `EmergencyCtaCard` payload is byte-for-byte the previous one (`medical`, `critical`, canned text, `isSOS: true`, location from `getCurrentLocation`); only the submit call (non-blocking) and the feedback wording changed. It imports nothing from `lib/ai/*` (enforced by `tests/citizen/ai-isolation.test.ts`). If geolocation is denied the SOS still fails with the existing message (unchanged: a location is required by the schema).

### 16.4 T3 interface contract as used by T4 (kept for T5+)
`classifyReportText`, `cancelClassification`, `prepareOnDeviceModel` (click only), `getOnDeviceAvailability`, `preloadAiSdk`, `urgencyChange`, `AI_FAILURE_MESSAGES`, `AI_SUGGESTION_NOTICE`, `AI_DISCLAIMER`. The AI badge is transient UI state and is never written to a document (`processedBy: "manual"`, `confidenceScore: null`).

### 16.5 Known limitations (read before touching reporting)
1. **Failure tracking is session-only.** A write queued offline stays in Firestore's own IndexedDB queue and is sent by the SDK later, even after a reload. If the server then REJECTS it after a reload, the SDK drops it, no promise exists any more, and nothing in the app can tell: the report simply never appears. The in-memory tracker is NOT persistent failure recovery. Rejection should be very unlikely: client and server share one validator/builder and a drift test, and the rules were verified against the same shape.
2. A failed submission is shown in history (with Retry) only until the page is reloaded.
3. **First use offline is not possible**: `signInAnonymously` needs the network once. `/home` is behind `RoleGate`, so anyone who reaches the form already has a persisted identity; the landing-page emergency button offline still fails (T8 PWA shell territory).
4. OSM tiles need a connection and OSM's usage policy applies (attribution shown; no prefetch/bulk/offline caching). The tile host sees the user's IP and viewport. If a Content-Security-Policy is ever added, allow `tile.openstreetmap.org` (+ data/inline styles used by Leaflet).
5. Language defaults to English and is a user choice (English/Bengali/Hindi/Other = `und`, or a code from a confirmed AI suggestion). It is not auto-detected.
6. `Saved on this device` is shown for pending writes whether or not the device is online; "Sending…" vs "Saved offline" wording depends on the browser's online hint.
7. Quick Start still submits a canned description and hard-coded urgency (`critical` for medical, else `high`), exactly as before.
8. The history row for a report that is pending shows operational status as "Not yet received" (not the mapper's `Submitted`).

### 16.6 Verification executed by the agent (scratch Linux clone of the supplied ZIP normalised to LF, `npm ci`, 2026-11-27)
- `npx tsc --noEmit`: clean (baseline clean).
- `npx tsx --test tests/ai/*.test.ts tests/security/*.test.ts tests/schema/*.test.ts tests/citizen/*.test.ts`: **112/112 pass** (baseline 84/84 + 28 new).
- `npx eslint .`: **22 errors / 10 warnings** (baseline 29 / 10; no finding in any new file; the reduction comes from removing old `any` in rewritten components).
- `next build`: succeeds (Turbopack, 12 routes). **Requires the public Firebase variables**; the scratch build used dummy placeholder values because the ZIP has no `.env.local`. Leaflet's JS and CSS are emitted as separate chunks and are absent from the prerendered HTML of `/`, `/home` and `/login`.
- `git diff --check` clean; patch verified with `git apply --check --ignore-whitespace` on a fresh CRLF copy of the ZIP.

**NOT executed by the agent:** Firestore rules emulator (rules unchanged), any browser run (offline/online transitions, Leaflet rendering, geolocation, DevTools Offline), real Firebase, App Check/AI in production, Vercel. Nothing was deployed.

### 16.7 Owner checks (T4 acceptance, about 20 minutes; desktop Chrome + one phone)
1. `npm ci`, `npm run dev`; sign in/emergency access; open `/home`.
2. DevTools Network -> Offline: submit the form; expect "Saved on this device", header "Offline · 1 waiting", history row "Saved offline". Reload while offline (row stays). Go online: row flips to Synchronized, exactly one document in Firestore, `processedBy: "manual"`, `confidenceScore: null`, `location` has `lat`/`lng` (+ `address` only if typed).
3. Repeat with Quick Start and one-tap SOS (SOS payload unchanged: `medical`, `critical`, `isSOS: true`).
4. AI (online, production domain or localhost debug token): write text, press "Get AI suggestion"; nothing changes until you tick a field and press Apply; try a lower-urgency case; edit the text and confirm the suggestion goes stale; submit with AI unavailable/offline.
5. Map: tap, drag the pin, "Use my location", type coordinates, go offline (notice appears, submit still works).
6. Mobile viewport: SOS stays first; form usable.
7. Optional: force a failure (for example sign out in another tab) and confirm "Failed" + Retry creates no duplicate.

### 16.8 Open items and recommended T5 starting points
- (Historical: T5 delivered the dashboards, map, limit and error handling listed here; summaries were deferred. See section 20.)
- Owner decisions still open: SOS category routing (D4), Option B provenance (needs a rules change; not needed so far), removing `/ai-check` later, rotating old test passwords. *(2026-12-30: password rotation is done.)*
- Deferred: dedupe/escalation (T6), alerts (T7), PWA shell/seed/docs alignment (T8).

## 17. Notes for the next agent

- Work from a clean LF checkout; the owner's Windows tree is CRLF. Produce `git diff` patches and test them with `git apply --check --ignore-whitespace` on a fresh copy of the repository.
- AI-produced category/urgency are suggestions confirmed by humans, never authoritative.
- Keep demo data simulated; never commit credentials or service-account files.
- Avoid `pkill -f` patterns that can match your own shell command line (this killed a shell once during T1).
- The sandbox used by previous agents could `npm ci`, run `tsc`, `eslint`, `next build` and `tsx --test`, and could install `firebase-tools`, but could NOT download the Firestore emulator JAR (blocked host) and could read GitHub only through `git clone` (the REST API and the fetch tool were rate-limited).
- T5 notes: responder UI must stay free of sample data (`tests/responder/no-mock-data.test.ts` guards it, including "no duplicate hiding" until T6); a `next/dynamic` map must live in a Client Component; do not symlink `node_modules` when building in a scratch copy (Turbopack cannot resolve it).
- T6 notes: the sweep logic is pure + a `SweepStore` abstraction (`lib/server/sweep-store.ts`); test it with `tests/t6/helpers.ts` (`MemoryStore`). Real Firestore transaction behaviour, the deployed index and the cron run were NOT verified by an agent. Keep every client module free of `lib/server/*`, `firebase-admin` and `CRON_SECRET` (`tests/t6/guards.test.ts`). Never log report content in server code.
- T7 notes: alert logic is pure + thin Admin adapter (`lib/server/alert-*.ts`); the public alert never holds creator data (`alertAudit` does); client alert code must not import server modules or write Firestore (`tests/t7/guards.test.ts`); Cache Components is enabled, so route handlers must not export `dynamic` and client code must not call `Date.now()` during render (use `use-alert-clock.ts`); `tests/t7/guards.test.ts` hash-pins rules, indexes, `firebase.json`, the messaging service worker, `messaging.ts`, `config.ts` and the package files: a task that changes one deliberately (T8's service worker, for example) must update the pin and say why.
- Information in this document that could not be verified is marked as such. If you find a conflict between this file and the repository, record both facts and ask the owner instead of silently choosing.


## 18. How to work with the owner

- Concise explanations, **one step at a time**, and exact **Windows PowerShell** commands with a plain-language note on consequences.
- **Minimum necessary changes**; preserve existing architecture and UI; no redesign.
- **One implementation task per prompt**, one consolidated **unified patch** for manual application (LF patches; the owner's tree is CRLF, so apply with `git apply --ignore-whitespace`; check first with `--check`).
- Plan first and wait for approval, unless the owner has explicitly approved implementation.
- Never commit, push, deploy or change Firebase Console/Vercel/billing settings; **never assume** the owner approved any of them. List the steps for the owner instead.
- Report test results honestly: *executed by the agent*, *owner-confirmed*, *not run*.

## 19. Project prerequisites, configuration and deployment (consolidated)

- **Stack:** Next.js 16.4 (Cache Components enabled; read `AGENTS.md` and `node_modules/next/dist/docs/` before Next code), React 19, Firebase JS SDK 13.3 (`@firebase/ai` 3.1, `@firebase/app-check` 0.13), Firebase Admin on Vercel server routes, Tailwind. No test runner dependency: tests run with `npx --yes tsx --test ...`; rules tests use `@firebase/rules-unit-testing`.
- **Plan restrictions:** Firebase **Spark** only; Gemini Developer API **free tier** only; no Blaze/billing, Cloud Functions, paid models or services, Cloud Storage, or Gemini API key.
- **Environment (`.env.example`):** `NEXT_PUBLIC_FIREBASE_*` (public web config); `NEXT_PUBLIC_GEMINI_MODEL`; `NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY`; server-only `FIREBASE_SERVICE_ACCOUNT_KEY` or `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (Vercel / `.env.local`, never `NEXT_PUBLIC_`); **server-only `CRON_SECRET` (T6; at least 32 random characters; without it `/api/system/sweep` is disabled)**. Redeploy Vercel after any `NEXT_PUBLIC_*` change.
- **Firebase Console prerequisites:** Firestore, Authentication (email, Google, **anonymous**), AI Logic (Gemini Developer API), App Check (reCAPTCHA Enterprise web app + debug token for localhost; enforce for AI Logic only), published Firestore rules and indexes from the repo (T2, deployed). Elevated roles only via `scripts/set-role.mjs` (section 5).
- **Deployment steps:** apply patch on a branch -> verification loop (section 11 and 15.7) -> owner console steps (15.8) -> Vercel env + deploy -> smoke test -> merge. Rules/index changes (when a future task has them) follow the order in section 13.

## 20. T5 — Responder actions and dashboards: what the patch implements

### 20.1 Objective and result
Make both responder dashboards truthful and functional without redesigning them: real Firestore data only, honest states, action failures that cannot look like success, a bounded queue, a real read-only map. No rules, indexes, API routes, auth, Firebase/Vercel config, dependencies, citizen code or env vars changed. The server contract (`PATCH /api/reports/[id]`, `planReportAction`) is unchanged; tests feed every UI payload to the real validator.

### 20.2 Files (baseline: the supplied ZIP, LF-normalised in the scratch repo; no commit hash claimed)
- **New pure modules (no Firebase/React; unit-tested):** `lib/utils/responder-view.ts` (queue limit constant, summaries, elapsed/ago labels, activity feed, queue reducer and error descriptions, live-state), `lib/utils/action-errors.ts` (`ResponderActionError`, status-to-message mapping, `responderLabel`), `lib/utils/report-action-client.ts` (`performReportAction`: injected token/fetch, one 401 retry with forced refresh), `lib/utils/report-action-payloads.ts` (request bodies, `escalationTargets`, input limits), `lib/utils/map-pins.ts`.
- **New hooks:** `lib/hooks/use-responder-queue.ts`, `use-now.ts`, `use-action-submit.ts`.
- **New components:** `components/responder/{incident-map,map-frame,queue-state}.tsx`.
- **Modified:** `lib/firebase/firestore.ts` (one shared listener with `limit(100)` and `includeMetadataChanges`, no fallback, no `any`; actions throw), `lib/types/report.ts` (mappers), `lib/types/incident.ts` and `lib/types/rescue.ts` (mock data deleted, types extended), both dashboards, queues, detail panel/workspace, all 7 dialogs, both maps, headers, sidebars, stats/overview, watch, activity and team panels, `status-pills.tsx`; README/documentation (one stale line each); tests.
- **Deleted:** `components/rescue/role-view-tabs.tsx`; `T5_HANDOFF.md` (superseded by `T6_HANDOFF.md`, itself retired in T6 in favour of `T7_HANDOFF.md`; its content is folded into sections 20, 21 and the T7 handoff). (`T7_HANDOFF.md` was retired in T7; `T8_HANDOFF.md` is retired in T8 in favour of `POST_T8_HANDOFF.md`.)
- **Tests added:** `tests/responder/*` (34) and 7 mapper tests (total 153 = 112 + 41).

### 20.3 Architecture
- **Queues:** `subscribeToMedicalQueue/RescueQueue(callback(items, meta), onError)` share `subscribeToDashboardQueue`: `where(assignedDashboard) + orderBy(urgencyWeight desc, createdAt desc) + limit(100)`. `meta = {fromCache, truncated (>=100 docs), skipped (documents that failed to map)}`. A malformed document is skipped and counted, not fatal. `useResponderQueue` exposes loading / ready / error; an error clears the rows. Selection is derived (never stored), so it falls back to the first incident.
- **No optimistic updates:** dialogs call the server; only a 2xx closes them (`onSuccess`); the live snapshot updates the UI. Errors stay in the dialog (`ActionAlert`) with the form preserved; Esc/backdrop/Cancel are ignored while a request is in flight.
- **Error mapping:** 401 -> sign in again (after one forced-refresh retry); 403 -> server message; 409 -> "report changed" with the server detail; 400/413 -> server message; 404; 5xx and network failures never claim the action was or was not applied.
- **Identity shown = identity recorded:** `responderLabel(user, role)` mirrors the server's `resolveActorName` (token name, else e-mail prefix, else role). The Firestore profile mirror is not used.
- **Payloads (verified against `planReportAction`):** acknowledge `{action, note?}`; assign `{action, unitName(1-80), note?}`; escalate `{action, urgency in high|critical and >= current, reason(3-500)}`; resolve `{action, resolutionNote(3-1000)}`. Acknowledge is enabled only for `status === received` (`awaitingAcknowledgement`).
- **Derived panels:** stats, units, activity and watch panels are computed from loaded reports (counts say they cover loaded reports). Elapsed time uses `createdAt`; `useNow` ticks every 15 s. Policy thresholds come from `ESCALATION_POLICY`, labelled informational.
- **Map:** `MapFrame` (`next/dynamic`, `ssr:false`, error boundary, empty/no-coordinate/tiles-unavailable/offline notices) wraps `IncidentMap` (Leaflet imperative, markers diffed by id, fit-to-pins once, pan to an off-screen selection, `isolate` so Leaflet panes never cover modals, tile `maxZoom` 17, OSM attribution, no prefetch). Leaflet CSS is imported inside the dynamic chunk (the prerendered `/dashboard` and `/rescue` HTML contain no Leaflet). The citizen picker is untouched.
- **Truthful UI:** no "AI urgency", "Human-confirmed", "En route", fabricated names/places, canned dialog text, pre-ticked confirmations, or "notifies" claims. `dispatched` shows as "Assigned". Rescue `normal` shows "Normal" (there is no "Medium"). A stored triage note is shown only when one exists.

### 20.4 Safety and boundaries kept
Server-side authorization untouched; no Admin SDK in client code; no direct report writes; SOS is displayed with an SOS marker and never filtered, merged or suppressed; `isDuplicateOf` is displayed only; no automatic escalation, dedupe, acknowledgement timers or processing; no storage use in responder code; Spark-only.

### 20.5 AI summaries — deferred (decision D6) and why
No server-side Gemini exists (no key; none may be added). A summary would run in the responder's browser through AI Logic with App Check and send victim text to the free tier (data-use terms unverified). Reports are at most 1000 characters, so the gain is marginal; responders cannot store a result without a new server route and a provenance decision; Vercel Previews get no App Check token. Revisit after T6, only as an optional, labelled, click-to-run, transient feature.

### 20.6 Verification
**Executed by the agent (scratch Linux clone of the supplied ZIP, normalised to LF, `npm ci`, 2026-11-28):**
- Baseline before changes: `tsc` clean; 112/112 tests; ESLint 22 errors / 10 warnings (matched the T4 record).
- After the patch: `tsc --noEmit` clean; **153/153** tests (`tests/ai`, `security`, `schema`, `citizen`, `responder`); ESLint **10 errors / 10 warnings** (the 12 `any` errors in `firestore.ts` are gone; no new warnings; remaining errors are pre-existing in `app/api/alerts`, login, citizen quick-start and `messaging.ts`); `next build` with placeholder Firebase env succeeds; prerendered `/dashboard` and `/rescue` HTML contain no Leaflet and no sample data; the responder map is a separate client chunk.
- `git apply --check --ignore-whitespace` against a fresh CRLF copy of the baseline.
**NOT executed by the agent (needs the owner's environment):** the rules emulator (rules unchanged), any browser run, real Firebase/Auth/claims, production Vercel, a mobile run, visual review of the maps, a second-tab conflict test.
**Owner checks (about 20 minutes; desktop Chrome + one phone):**
1. Sign in as the medical and rescue test accounts; with an empty queue confirm real empty states and no sample rows or names.
2. Submit SOS, Quick Start and a full report; confirm each appears on the right dashboard with a pin and the SOS marker.
3. Acknowledge, assign (free-text unit), escalate (reason, target) and resolve; confirm the dialog closes only on success and the row updates from the live feed.
4. Force a rejection (acknowledge the same report in two tabs; or act as the wrong role) and confirm the message and that the dialog stays open with its text.
5. Go offline in DevTools: the header should say saved data, the notice should appear, and actions should fail honestly.
6. Confirm the maps load tiles, select a pin and a row both ways, and that an open dialog is not covered by the map.
7. If you have more than 100 reports in a queue, confirm the truncation notice.

### 20.7 Limitations (read before touching responders)
- No roster/availability/notifications; unit names are free text. Nav items, header search and notifications are visibly disabled, not implemented.
- `limit(100)` follows urgency order, so resolved high-urgency reports occupy slots; a status-aware index would fix it (needs an owner-deployed index change).
- If the index is missing the dashboards show an error (by decision) instead of data.
- Firestore's persistent cache is not cleared on sign-out (shared devices); OSM tile requests reveal approximate viewed areas to OSM (zoom capped at 17).
- Counts are for loaded reports only. "Awaiting acknowledgement" means `status === received` (the policy's definition).
- Report `aiTriageSummary`/`aiTriageLabel`/`reviewedBy`/`priorityConfirmedBy` may exist on legacy documents; only a stored triage summary is displayed (as "Stored triage note").

### 20.8 Open items and T6 starting points
T6 (section 21) implemented the items this section deferred (dedupe, automatic escalation, a real Escalation Watch); statements in 20.3-20.7 that say these are "not active" describe T5 only and are superseded by section 21. See `T7_HANDOFF.md`. Owner decisions still open: SOS category routing (D4), Option B provenance, removing `/ai-check`, rotating old test passwords, deployment state of rules/indexes/App Check (never inspected by an agent). *(2026-12-30: password rotation is done; FCM planning is in section 24.)*

## 21. T6 — Process (dedupe), automatic escalation, real Escalation Watch: what the patch implements

### 21.1 Objective and result
Server-side duplicate processing and automatic escalation on the Spark plan, a secured sweep route, human review of uncertain duplicates, grouped queues and a real Escalation Watch, without touching `firestore.rules`, adding dependencies, Cloud Functions or paid services. **T6 has since been merged into `main`, deployed, and its production cron sweep verified (owner-confirmed, 2026-11-29).**

### 21.2 Architecture (pure logic + thin adapters)
- `lib/constants/report.ts` (additions): `escalationThresholdMinutes`, `WATCH_POLICY`, `DEDUPE_POLICY` (30 min, 0.5 km, scan limit 100, batch 50, 24 h first lookback, 120 s watermark overlap), `SWEEP_POLICY` (lease 120 s, throttle 60 s, run budget 40 s, escalation page 50 x 4 pages, secret minimum 32), `SYSTEM_ACTORS`, review reasons/states and texts.
- Pure, unit-tested server modules (no Firebase): `lib/server/geo-time.ts` (Haversine, timestamp and coordinate validation), `dedupe.ts` (`evaluateCandidate`, `planDedupe`), `escalation.ts` (`planAutoEscalation`), `sweep-lease.ts`, `sweep-auth.ts`, `duplicate-review.ts`, `sweep-runner.ts` (both passes + `runSweep`), `sweep-store.ts` (the `SweepStore`/`StoreTx` interface and `FieldOp` sentinels).
- Production adapter: `lib/server/sweep-store-admin.ts` (Admin SDK; `toAdminUpdate`). State document `system/sweep` (lease, throttle, watermark); `firestore.rules` already denies every client access to collections it does not list, so no rules change.
- Routes: `POST /api/system/sweep` (cron secret or responder token), `POST /api/reports/[id]/duplicate` (responder; confirm/dismiss/unlink).
- Client: `lib/utils/{duplicate-groups,escalation-watch,sweep-client,duplicate-review-client}.ts`, `lib/hooks/use-sweep-backup.ts`, `components/responder/{duplicate-review-panel,queue-grouping,watch-parts}.tsx`, new wrappers in `lib/firebase/firestore.ts`. The browser only ASKS; the server decides and writes.

### 21.3 New server-managed report fields (all optional; legacy documents lack them)
`processedAt` (existing type; the idempotency guard), `processingOutcome` (`linked|review|no_match|sos_excluded|invalid_location|invalid_report|scan_truncated`), `isDuplicateOf` (existing), `duplicateLinkedBy` (`auto|human`), `duplicateReview` (`{state: pending|confirmed|dismissed|unlinked, reason, candidateIds (server suggestions), ...}`), `linkedReportCount` (counter on the primary), `escalationType` (`auto|manual`; absent on pre-T6 escalations = "unknown"). `peopleAffected` is never touched.

### 21.4 Duplicate processing rules
- Reports are selected by a `createdAt` watermark in `system/sweep` (first run: last 24 h only; older legacy reports stay unprocessed), oldest first, up to 50 per run, with paging; the first failing report stops the pass so older reports are never skipped.
- Candidates: same category, at most 30 min older (ties by id), at most 0.5 km (Haversine), non-SOS, not resolved, not a duplicate, not awaiting review, already processed (so no chains).
- Decision: SOS or invalid category/time/coordinates -> mark processed (no link). Exactly one eligible primary AND urgency not higher AND subject still `received` and not escalated -> link (transaction re-reads the subject and the primary and re-plans; `processedAt` guard). Otherwise -> review (`ambiguous`, `higher_urgency`, `truncated_scan`, `subject_already_actioned`). Truncated scan with matches -> review; without matches -> `scan_truncated` outcome.
- Human review (server-validated): confirm only a primary from the server's stored candidate list (re-checked against the same criteria; no SOS, no chains, no resolved primary, no pending-review primary, a report with linked duplicates cannot become one); dismiss; unlink (any link; decrements the counter, never below zero; the report is then an ordinary report again and the automatic escalation rules apply to it).

### 21.5 Automatic escalation
`planAutoEscalation`: `status == "received"`, `escalated == false`, no `isDuplicateOf`, urgency critical >= 10 min or high >= 20 min after `createdAt`; high -> critical, critical stays; normal never; SOS eligible. Writes `escalated`, `escalationType: "auto"`, `urgency`/`urgencyWeight`, `escalatedAt`, `escalationLevel` +1, an activity entry (actor `system_timeout`, role `system`) and `escalationLog/auto_<reportId>` (created with `create`, so it can never be duplicated). Query: `status == received, escalated == false, urgency == X, createdAt <= cutoff`, oldest first, 50 per page, 4 pages per urgency (a backlog of old linked duplicates can occupy the pages; the result is flagged `truncated`). **Requires the new index; there is no fallback query** (the sweep reports `escalation_index_missing`). Separate from `planReportAction` (responder-only path, unchanged except that manual escalations now also record `escalationType: "manual"`).

### 21.6 Sweep route, authentication, lease
`POST /api/system/sweep` only. `CRON_SECRET` missing/blank/under 32 characters -> 503 for everyone (fails closed). Cron: bearer equals the secret (SHA-256 + `timingSafeEqual`). Dashboard backup: a verified responder (medical/rescue/admin) ID token (JWT-shaped bearers only). Lease/throttle in one transaction: overlapping run -> 200 `ran:false, reason:running`; within 60 s of the previous start -> 200 `ran:false, reason:throttled`. The passes are independent (a failing duplicate pass does not stop escalations). Any unexpected failure -> 500 with error codes (`dedupe_failed`, `dedupe_index_missing`, `escalation_failed`, `escalation_index_missing`, `lease_release_failed`, `sweep_failed`). Responses and logs hold counts and codes only, never report content. `maxDuration = 60` is declared; the platform limit on the owner's plan was not verified.

### 21.7 UI
- Queues: linked duplicates collapse under their primary (counter, per-row disclosure, global "Show all"); never collapsed when the primary is not displayed, resolved, itself a duplicate, either side is SOS, or the duplicate has been acted on; "Needs review" filters; badges; the stored `linkedReportCount` is disclosed when it exceeds the loaded children. Statistics still count every loaded report (duplicates included).
- Detail panels: duplicate review panel (confirm/dismiss/unlink) and the escalation type.
- Escalation Watch (both dashboards): per-report status (resolved, covered by primary, auto/manual/legacy escalated, acknowledged, awaiting, approaching at 80% of the threshold, past threshold, overdue = threshold + 5 min, normal not subject, time unknown), counts by status for loaded reports, honest policy text, cached-data qualification and what THIS dashboard's backup trigger last saw (no server-wide "last sweep" is readable by clients).
- Dashboard backup: `useSweepBackup` (mounted + online + visible, about every 5 minutes with jitter, one token refresh on 401).

### 21.8 Limitations (read before relying on it)
- Automatic behaviour exists only while the scheduler (cron-job.org) and/or an open responder dashboard calls the route; it is NOT real-time and needs `CRON_SECRET` set in Vercel. If nobody calls it, nothing escalates.
- The new index must be deployed first; until it is built the escalation pass fails (reported, never silent).
- Real Firestore transaction concurrency, the index, cron-job.org and the production route were NOT verified by an agent (the tests use an in-memory store that serialises transactions).
- Reports without `escalated: false` (some legacy/seed documents) are not matched by the escalation query; reports older than the 24 h first lookback are never deduplicated.
- Only processed reports can be primaries, so a report that arrives while an older nearby one is still unprocessed may stay separate.
- Old linked duplicates still `received` can fill the escalation pages (flagged `truncated`); acknowledging or resolving the primary does not change them.
- The responder queues still `limit(100)` by urgency; a duplicate outside the loaded set is not shown (its primary shows the stored count).
- `system/sweep` is server-only; no client can read the last run time.

### 21.9 Verification
**Executed by the agent (scratch Linux clone of the supplied ZIP normalised to LF, `npm ci`, 2026-11-28):** baseline reproduced first (tsc clean, 156/156 tests, ESLint 10 errors / 10 warnings). After the patch: `tsc --noEmit` clean; **249/249 tests** (156 existing + 93 new in `tests/t6`, including `tests/security/admin-auth-load.test.ts`); ESLint **10 errors / 10 warnings** (unchanged; no finding in any new file); `next build` (placeholder Firebase env) succeeds with the two new routes; a local smoke test of the sweep route's gating (no secret and short secret -> 503, missing/wrong bearer -> 401); mutation checks (weakening the ambiguity rule, the status guard and the SOS grouping rule were each caught by tests); `git apply --check --ignore-whitespace` against a fresh CRLF copy.
**NOT executed by the agent:** Firestore emulator/rules tests (rules unchanged), real Firestore transactions, index build, a successful authenticated sweep, cron-job.org, Vercel, any browser run.
**Owner steps (in this order):** (1) apply the patch on a branch and run the checks; (2) generate a secret (at least 32 random characters) and set `CRON_SECRET` in Vercel (Production; never `NEXT_PUBLIC_`); (3) `firebase deploy --only firestore:indexes` and wait until `(status, escalated, urgency, createdAt)` is built; (4) redeploy Vercel; (5) create a cron-job.org job: POST `https://rapid-aid-two.vercel.app/api/system/sweep`, every 5 minutes, header `Authorization: Bearer <CRON_SECRET>`, treat non-2xx as failure; (6) smoke test: sign in as a responder, submit two nearby same-category reports, submit an unacknowledged high/critical report and wait past the threshold, confirm linking/review/escalation and the activity trail, check that an SOS is never grouped; (7) merge.

## 22. T7 — Alerts (public alert feed; M1-M4 and M6; M5 / FCM deferred): what the patch implements

### 22.1 Objective, result and scope
Responders publish public alerts that every signed-in user can read, with strict server-side validation, a privacy split (public alert vs private audit record), geographic cells, expiry, cancellation, a citizen feed with honest offline/cache wording and responder tooling. **M5 (FCM / push notifications) was explicitly EXCLUDED and is deferred beyond T7:** no push, no FCM, no VAPID variable, no `pushSubscriptions` collection or route, no new or changed service worker, no change to `lib/firebase/messaging.ts`. T7 never claims that anyone was notified or that an alert was delivered; the UI says "Published to the alert feed." `T7_IMPLEMENTATION.patch` awaits the owner: nothing is merged or deployed.

### 22.2 Owner-approved decisions (D1-D11; do not re-plan)
D1 creator UID/name stay out of public alert documents (server-only `alertAudit`; public role label only). D2 M5/FCM excluded entirely. D3 a hand-written service worker with its own scope is a FUTURE decision, not implemented. D4 `pushSubscriptions` is a possible FUTURE architecture, not created. D5 all responders (medical, rescue, admin) may create alerts of any severity including critical, and any responder may cancel any alert. D6 `GET /api/alerts` stays unauthenticated but hardened. D7 maximum duration 7 days, default 24 h, maximum radius 25 km, region-label-only alerts allowed (feed-only). D8 `.env.example` has placeholders only (unchanged by T7: no new variable). D9 no legacy-alert cleanup (none was needed: the projection tolerates legacy documents). D10 test-account passwords/accounts NOT touched. D11 `PATCH /api/alerts/[id]` implements cancellation.

### 22.3 Architecture
- Shared, browser-safe: `lib/constants/alert.ts` (severities, limits, durations, radius, grid, labels, body limit, cache header), `lib/utils/geo.ts` (`haversineKm`, `isValidCoordinate`, `LatLng`, moved from `lib/server/geo-time.ts`, which re-exports them so every T6 import still works), `lib/utils/alert-geo.ts` (cells, exact check), `lib/validation/alert.ts` (validator + form->request builder used by BOTH the dialog and the route), `lib/types/alert.ts` (`Alert` stored shape without creator fields, `LegacyAlertRead`, `PublicAlert`, `AlertView`, request types).
- Server (pure + thin adapter, like T6): `lib/server/alert-plan.ts` (public doc, audit doc, role-derived issuer label, idempotent id, cancel decision), `alert-public.ts` (`toPublicAlert`: explicit allowlist projection, tolerant of legacy documents), `alert-store-admin.ts` (Admin adapter: atomic batch create of both documents, bounded list query, cancel transaction).
- Routes: `POST /api/alerts`, `GET /api/alerts`, `PATCH /api/alerts/[id]`. No `dynamic` segment config: the project enables Cache Components, which rejects it; the build lists all three as dynamic (`ƒ`).
- Client: `lib/firebase/alerts.ts` (listener + `createAlert`/`cancelAlert`; imports no Firestore write function), `lib/utils/alert-client.ts` (injected-dependency wrapper: token refresh once on 401, error mapping, `generateRequestId`), `lib/utils/alert-view.ts` (pure: legacy mapping, expiry filter with injected clock, sorting, notices, distance text, reducer), `lib/hooks/use-active-alerts.ts` + `use-alert-clock.ts`.
- UI: `components/alerts/alert-card.tsx` (light/dark, `role="alert"` on critical), `components/citizen/{alert-feed,alert-bell}.tsx`, `components/responder/{alert-panel,create-alert-dialog}.tsx`; integrated into `app/(user)/home/page.tsx` (under the header, above the SOS card), both responder dashboards and all three headers.

### 22.4 Data model
- `alerts/{alertId}` (PUBLIC read for signed-in users; server-only write): `alertId, title, message, severity, area (plain label, "" if none), coordinates|null, radiusKm|null, geoCells[], active (always true at creation), issuedBy (role label), createdAt, expiresAt`. NO creator UID or name.
- `alertAudit/{alertId}` (server only; no rule exists, so the default deny applies): `alertId, createdByUid, createdByName, createdByRole, requestId|null, createdAt` and, after cancellation, `cancelledAt, cancelledByUid, cancelledByName, cancelledByRole, cancelReason|null`.
- Alert id: `al_` + first 32 hex of sha256(`uid:requestId`) when a valid `requestId` is sent (a retry returns the existing alert with `duplicate: true`; another user with the same `requestId` gets a different alert), otherwise `al_` + a random UUID.
- `geoCells`: ids `g{latIdx}_{lngIdx}` on a 0.2-degree grid covering the circle's bounding box (+1% safety margin); the longitude span widens with latitude (`asin(sin d / cos lat)`); columns wrap at the antimeridian; a circle touching a pole or needing more than 64 cells is rejected with a clear message; region-only alerts store `[]`. Cells are only a coarse index: `isWithinAlert` (exact Haversine) decides. Nothing in T7 uses cells for recipient selection (there is no push).

### 22.5 API behaviour
- `POST /api/alerts` (responder): authenticates BEFORE reading the body; 8 KB limit (header check + real length) -> 413; invalid JSON -> 400; strict validation (shared validator) -> 400 with a field message; reads ONLY `severity, title, message, area, coordinates, radiusKm, durationHours, requestId` (extra fields, including `alertId`, `active`, `createdBy`, `issuedBy`, timestamps, `geoCells`, are ignored; own `__proto__`/`constructor`/`prototype` keys are rejected; the legacy object-shaped `area` is rejected). Server sets issuer label (from the verified role claim), `createdAt`/`expiresAt` (server clock), `active: true`, `geoCells`. One atomic batch `create` for `alerts` + `alertAudit` (an existing alert is never overwritten). 201 `{success, alertId, duplicate:false}`; 200 with `duplicate:true` for an idempotent retry; generic 500 `Failed to publish the alert.`; logs only the error name.
- `GET /api/alerts` (public): one query `expiresAt > now`, `orderBy(expiresAt asc)`, `limit(50)` (existing single-field index), `active === false` filtered afterwards (a composite index would be needed to filter in the query, so cancelled alerts can occupy slots until they expire), explicit allowlist projection (`alertId, title, message, severity, area, coordinates, radiusKm, issuedBy, createdAt, expiresAt`; no `geoCells`, no `active`), `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`, generic 500 with `no-store`.
- `PATCH /api/alerts/[id]` (responder): body `{action:"cancel", reason?}` (anything else -> 400; extra fields ignored; no edit). Transaction: missing OR expired -> 404 (same message); already cancelled -> 200 `alreadyCancelled:true` with no writes (the first cancellation's audit data is never overwritten, also after expiry); otherwise the public alert gets ONLY `active:false` and the actor, role, time and reason are merged into `alertAudit`.

### 22.6 UI behaviour
- Citizen `/home`: `AlertFeed` shows every active, unexpired alert (severity, then newest), 3 collapsed with "Show all"; loading, error (with retry), honest empty text "No active alerts. This does not mean there is no danger.", cached/offline notices ("saved on this device ... may be out of date ... new alerts cannot arrive until you are back online"), truncation and unreadable-document notices, and a note when alerts expired while the page was open. Location NEVER hides an alert and is NEVER requested automatically: "Show distance from my location" is an explicit click (held in memory only). The header `AlertBell` shows the real count of active alerts (no badge while loading or at zero; no unread concept; the old permanent red dot is gone) and moves focus to the feed.
- Responders (both dashboards): `AlertPanel` (active list, "New alert", per-alert "Cancel alert" with an optional private reason), working header bell with the real count (replaces the disabled bell). `CreateAlertDialog`: severity, title, message, area label, typed latitude/longitude/radius, "Use my location" (explicit click), duration (1 h, 6 h, 24 h default, 72 h, 7 days), a confirmation checkbox (public to every signed-in user, cannot be edited, a responder can cancel it, no private or sensitive personal information) and the statement that nothing is pushed to devices. The dialog is mounted only while open, so each opening has a fresh form and one `requestId` reused for retries. Success wording is "Published to the alert feed."
- All text is rendered through React (no HTML injection). No browser storage, no sample data.

### 22.7 Tests (`tests/t7`, run with `npx --yes tsx --test <files>`; tsx is not a dependency)
`validation.test.ts`, `geo.test.ts` (known Haversine distances, equator/prime meridian, antimeridian, high latitudes, poles, 64-cell cap, a seeded randomized coverage test: about 1,000 accepted circles x 40 sampled points, including edge points), `plan.test.ts` (privacy, idempotent ids, cancellation), `projection.test.ts` (legacy documents, Timestamp variants, no leaks), `client.test.ts` (expiry with an injected clock, sorting, notices, legacy mapping, reducer, API wrapper retry and error mapping), `guards.test.ts` (static guards: auth before parsing, allowlist projection, no `err.message`, no server imports in client code, no client Firestore writes, hash pins on rules/indexes/`firebase.json`/service worker/`messaging.ts`/`config.ts`/package files, `.env.example` keys, no FCM/push/VAPID/`pushSubscriptions`/subscription route/service-worker change, no unconditional red dot, no delivery claims, no browser storage, no automatic geolocation, integration order). Mutation checks performed by the agent (each caught): removing the antimeridian wrap, shrinking the longitude span, writing `createdBy` into the public document.

### 22.8 Verification (executed by the agent in a scratch Linux copy of the supplied ZIP normalised to LF, `npm ci`, 2026-11-29)
Baseline reproduced first: `tsc` clean; 249/249 tests (this time `.env.example` was present); ESLint 10 errors / 10 warnings; build succeeds. After the patch: `tsc --noEmit` clean; 355/355 tests (249 existing + 106 new); ESLint 6 errors / 10 warnings (the 4 removed errors were the `no-explicit-any` findings in the old `app/api/alerts/route.ts`; no finding in any new or changed file); `next build` succeeds (route table equals the baseline plus the dynamic `/api/alerts/[id]`; `/home`, `/dashboard`, `/rescue` remain static shells); `next start` smoke test without Firebase credentials: POST and PATCH without a token -> 401, bad token -> 401, GET -> generic 500 with `no-store` and no internal message; `git apply --check --ignore-whitespace` against a fresh CRLF copy.
**NOT executed:** any live Firebase/Firestore access (batch/transaction behaviour, the real `expiresAt` query, rules emulator), a successful authenticated POST/PATCH, a browser or real-device run, offline/cache behaviour in a browser, Vercel, cron, deployment. The rules emulator was not run (rules unchanged).

### 22.9 Limitations (read before relying on it)
- **No push.** Alerts reach only people who open the app and are online (or whose device cached them earlier). An offline device cannot receive new alerts; a cached alert may already be cancelled or expired on the server and is labelled as possibly out of date. Absence of alerts is never reassurance.
- `limit(50)` ordered by `expiresAt`: with more than 50 unexpired alerts (cancelled ones count) the soonest-to-expire 50 are loaded and a truncation notice appears. A composite index could fix this but needs an owner-deployed change.
- A cancelled alert disappears from clients when their listener receives the update; offline clients keep showing it until then.
- No rate limiting, no edit, no map picker (typed coordinates + "Use my location"), no alert history UI, no read receipts. The audit record is not shown anywhere in the UI (read it in the Firebase Console).
- Alerts written before T7 may lack `expiresAt`: they are not returned by either query (documents without the field are not matched). No cleanup was done (D9); the projection tolerates legacy shapes (creator fields, object-shaped `area`) if they do appear.
- Legacy collection `alerts` contents were never inspected in production by an agent. `scripts/seed-firestore.mjs` (dev project only, T8 owns its alignment) still seeds legacy-shaped alerts (`createdBy` as a name string, no `issuedBy`/`geoCells`): they display correctly through the tolerant projection (issuer shown as "Responder", creator never shown) but are not canonical T7 documents.
- Cache Components: `Date.now()` must not run during prerender; the alert clock (`use-alert-clock.ts`) reads the time only after subscribing in the browser (the feed shows "loading" until then).

### 22.10 Deployment (owner)
No new environment variable, dependency, rule or index. Apply the patch on a branch, run the checks, merge, redeploy Vercel. Optional smoke test: sign in as a responder (any role), publish an alert with and without a map area, confirm it appears on `/home` for a citizen account, cancel it, confirm it disappears, confirm `alertAudit/{id}` in the Console holds the creator and the cancellation, and confirm the public alert document has no creator fields. Test offline behaviour in desktop Chrome (DevTools offline): previously loaded alerts show with the cached notice; none arrive.

### 22.11 Open items after T7
M5 / FCM (needs its own plan: permission flow, VAPID, `pushSubscriptions` or equivalent, service-worker scope, recipient selection from `geoCells`); T8 PWA/service worker (done in T8, section 23); test-account password rotation (D10: untouched); legacy alert cleanup only if real documents prove it necessary. *(2026-12-30: password rotation is done; FCM planning is in section 24.)*

## 23. T8 — Offline shell, seed/docs alignment, demo checklist: what the patch implements

> **Status update (2026-12-30):** T8 was merged through PR #11 (merge commit `08840e1`, 2026-11-29). Production deployment and verification remain unconfirmed. README now links a demo video (the agent has not viewed it), so the "add the video link" item in 23.11 is closed. The text below is the record as written at implementation time.

Implemented 2026-11-29 in `RAPIDAID_T8_IMPLEMENTATION.patch`. Baseline: the owner's supplied `RapidAID-T8-source.zip` (stated to match GitHub `main` at `49c5bbb`; the ZIP has no `.git`, so the commit, PR #10 and the sync were taken from the owner and not verified). The owner approved the plan and eleven decisions before implementation (23.2). Counts as COMPLETED only after the owner applies the patch, runs the checks in 23.11 and merges it. The practical handoff is `POST_T8_HANDOFF.md`.

### 23.1 Verified baseline and discrepancies found in the T8 handoff / context file
- Baseline checks on the ZIP (before changes): `tsc` clean; 354 of 355 tests passed, the one failure being the T7 hash-pin guard; production build passed with placeholder env; `eslint` 6 errors / 11 warnings (all pre-existing).
- **T7 status** in both documents was outdated (said not merged/deployed); it is merged (PR #10), deployed and production-tested (owner-confirmed).
- **`public/firebase-messaging-sw.js` was NOT unchanged.** The owner supplied `git diff 4966cee..HEAD`; reverse-applying it to the current file reproduces the old pin exactly. Change = formatting plus icon/badge `/logo.svg` to `/RapidAID logo.png`. No push, no config change.
- **`package.json` / `package-lock.json` pins were stale** (Leaflet and `@types/leaflet` added after T7); the guard test's dependency list had already been updated, its hashes had not.
- **The context file wrongly said Leaflet was not installed** (it has been since T4; the README map row was already right) and that App Check was not initialised (T3 did). Corrected.
- README drift that actually remained (the handoff listed Leaflet, which was already correct): shadcn/ui, Framer Motion, Remote Config, a Notifications row implying FCM, a "Service worker planned" row, "AI-generated case summaries", "AI-powered emergency triage", an "AI processing state badge on every report", "voice" input, "classified on-device, works fully offline", a Hybrid-AI table implying AI duplicate merging and cross-report summarisation, and a placeholder demo-video link. `documentation.md` had the same plus `next-pwa` and "Gemini Nano 4".
- Seed drift was wider than the handoff said (23.6).
- `app/favicon.ico` and `public/RapidAID logo.png` are the same 1920x1795, 407 KB PNG (the `.ico` is a PNG): unsuitable as PWA icons, so dedicated icons were generated; left otherwise untouched.

### 23.2 Approved decisions
1. Cache only `/`, `/home`, `/login`; never `/dashboard`, `/rescue`, `/api/*`, auth or user data. 2. Generate `icon-192`, `icon-512`, `icon-maskable-512` from the existing logo (uniform scale, no distortion, padding; maskable content inside the safe zone). 3. Leave `messaging.ts`, `config.ts` and `firebase-messaging-sw.js` unchanged; document and test the shared-scope hazard; implement no push. 4. Seed account creation is opt-in and off by default; never modify existing accounts, claims or user documents. 5. Seed: no fabricated AI provenance, no external media, canonical schemas, canonical alerts plus private audit records, fictional Kolkata coordinates, remove `resources`, new `seed-` ids, never overwrite, no deletion or cleanup, synthetic owners marked as demo data. 6. `start_url` is `/`. 7. `skipWaiting`, `clients.claim`, production-only registration. 8. `no-cache` header for `/sw.js`. 9. Retire `T8_HANDOFF.md`, add `POST_T8_HANDOFF.md` and `DEMO_CHECKLIST.md`. 10. Correct all inaccurate technology, AI, offline and notification claims. 11. No write-based testing against production Firebase; no emulator or dev project was available, so live write testing was skipped (23.11).

### 23.3 Files
**Added:** `public/sw.js`, `public/offline.html`, `public/manifest.webmanifest`, `public/icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png`, `components/pwa/service-worker-register.tsx`, `scripts/seed-data.mjs`, `tests/t8/{sw-policy,pwa-guards,seed-conformance,seed-script,docs-drift}.test.ts`, `tests/t8/helpers/mock-fetch.mjs`, `DEMO_CHECKLIST.md`, `POST_T8_HANDOFF.md`. **Modified:** `app/layout.tsx`, `next.config.ts`, `scripts/seed-firestore.mjs`, `tests/t7/guards.test.ts`, `README.md`, `documentation.md`, this file. **Deleted:** `T8_HANDOFF.md`. **Unchanged on purpose:** rules, indexes, `firebase.json`, `.firebaserc`, `.env.example`, `package.json`, `package-lock.json`, `lib/firebase/*`, `public/firebase-messaging-sw.js`, all of `app/api`.

### 23.4 PWA and service-worker architecture
Manifest: static `public/manifest.webmanifest` linked through the layout metadata (avoids Cache Components uncertainty with `app/manifest.ts`); `display: standalone`, `scope` and `start_url` `/`, theme `#2d5bf0` (brand blue), background `#ffffff`, three PNG icons. `viewport.themeColor` added. `components/pwa/service-worker-register.tsx` is the only app-level registration: production only, `scope: "/"`, `updateViaCache: "none"`, silent on failure, no `Date.now()` during render (Cache Components rule).

`public/sw.js` is **fail-safe: allowlist only**. `classifyRequest` (pure, exported for tests when `module` exists) returns `pass` for: non-GET; cross-origin; `/api/*`, `/__/*`, `/sw.js`, `/firebase-messaging-sw.js`; paths with encoded `%2e`/`%2f`/`%5c` (found by a test: `/_next/static/..%2fapi%2falerts` would otherwise have matched the static prefix); requests with `Authorization`, an `RSC`/`Next-Router-State-Tree` header, `Range`, or `?_rsc`. Handled kinds: `page` (`/`, `/home`, `/login`: network first, stored only if `isCacheable`, replayed only when the network fails, keyed by pathname, `ignoreVary` on lookup because Next sends `Vary` headers), `page-offline-only` (every other navigation: network first, never stored, `offline.html` only on network failure), `static` (`/_next/static/**`, cache first, 150-entry cap), `shell-asset` (`/offline.html`, `/icons/icon-192.png`, precached), `public-asset` (`/RapidAID logo.png`, `/logo.svg`: network first). `isCacheable`: status 200, `type: basic`, not redirected, no `no-store`/`private`, no `Set-Cookie`, no `Vary: *`, HTML for pages. Caches `rapidaid-shell-v1`, `rapidaid-static-v1`; `activate` deletes only older `rapidaid-*` caches. `next.config.ts` adds `Cache-Control: no-cache, no-store, must-revalidate`, JS content type and `nosniff` for `/sw.js` only.

Offline honesty: `public/offline.html` is self-contained (no script, no remote URL) and says it cannot confirm that help was requested, that saved reports are sent when the app is next opened with a connection, and that earlier alerts may be out of date. Pages are stored only when loaded while the worker controls them (first visit installs, next online load stores). Data and alert freshness come from Firestore's persistent cache with its existing labelling; the worker never touches `/api/alerts`.

### 23.5 Coexistence with the Firebase messaging worker
Unchanged and unregistered by the app. **Shared-scope hazard:** `requestPushPermissionAndSaveToken` registers `/firebase-messaging-sw.js` at the default scope `/`; a browser keeps one registration per scope, so a second worker script registered at the same scope would replace the first: this one would replace `sw.js` (and vice versa). Future push work must give the FCM worker its own scope, for example `firebase-cloud-messaging-push-scope`, or merge both deliberately, and update the guards. Guarded now: `sw.js` has no push/notification/Firebase/remote/storage code; exactly two `serviceWorker.register(` calls exist in app code (the shell registrar and `messaging.ts`); no caller of the two FCM helpers; no VAPID text; no push route.

### 23.6 Seed alignment
`scripts/seed-data.mjs` (pure builders) and `scripts/seed-firestore.mjs` (create-only writer). 8 reports (4 medical, 4 rescue-dashboard; 2 SOS; 2 escalated: one manual, one automatic; 2 unacknowledged on purpose so a real sweep demonstrates escalation), 2 escalation-log entries, 3 alerts (2 with a circle, 1 label-only) and 3 `alertAudit` records. Canonical shapes proved against the real constants, `planAutoEscalation`, `validateNewAlert`, `planCreateAlert`, `computeGeoCells` and `toPublicAlerts`. A JS copy of the geoCells algorithm is used (the script is plain Node); a test proves equality for every seeded circle. Findings fixed during testing: `updatedAt` earlier than `syncedAt` on three reports. Old seed problems removed: fabricated `processedBy` cloud/on-device with confidence, AI triage labels, Unsplash URLs, legacy escalation-log fields, `createdBy` string alerts without `issuedBy`/`geoCells`/audit, Chennai coordinates, an invalid `peopleAffected: 0`, missing required keys, `resources` seeding, and writes that overwrote (PATCH). New behaviour: `POST ...createDocument?documentId=` (409 = skipped), `seed-` id guard in code, typed project confirmation, refusal of the `.firebaserc` default project, `SEED_DRY_RUN`, shell variables win over `.env.local` (the old parser overrode them), accounts only with `SEED_CREATE_TEST_USERS=yes` and then new accounts only, no document listing, secrets never printed. Owners are synthetic (`seed-citizen-00N`): responders read all reports (rules `isResponder()`; queries use `assignedDashboard`); citizen history queries `userId` and therefore never show them.

### 23.7 Documentation
README and `documentation.md`: removed shadcn/ui, Framer Motion, Remote Config, `next-pwa`, "Gemini Nano 4"; Notifications is "Not implemented"; Offline row describes persistence plus the shell; AI described as optional, advisory, confirmed by the person, never stored as AI-processed, SOS/Quick Start never use AI, duplicates/escalation rule-based, summaries not implemented; voice removed; hybrid table rewritten; new sections on the offline shell and demo data; placeholder video link replaced by a pointer to `DEMO_CHECKLIST.md`. `tests/t8/docs-drift.test.ts` keeps these from regressing.

### 23.8 Hash pins
`tests/t7/guards.test.ts`: three pins re-baselined with documented reasons (service worker: verified formatting + icon diff; `package.json` and `package-lock.json`: Leaflet). Other pins unchanged and still matching. Public-scripts assertion now allows exactly `firebase-messaging-sw.js` and `sw.js`; housekeeping test now expects `POST_T8_HANDOFF.md` and no `T8_HANDOFF.md`.

### 23.9 Tests and verification (executed by the agent, scratch Linux copy, `npm ci`)
**Executed by the agent** (scratch Linux copy of the supplied ZIP, LF-normalised, `npm ci`; the final patch was also applied to a fresh CRLF copy of the original ZIP and the checks below were repeated there):
```
npx tsc --noEmit                                                    # clean
FILES=$(find tests -name '*.test.ts' | sort); npx --yes tsx --test $FILES
                                                                    # 424 tests, 424 pass, 0 fail (355 existing + 69 in tests/t8)
npx eslint .                                                        # 6 errors / 8 warnings (baseline 6 / 11, all pre-existing; none in T8 files)
npm run build                                                       # succeeds with placeholder NEXT_PUBLIC_FIREBASE_* values; route table unchanged
git diff --check
git apply --check --ignore-whitespace RAPIDAID_T8_IMPLEMENTATION.patch   # on a fresh CRLF copy of the original ZIP
```
New tests (69): `tests/t8/sw-policy.test.ts` 19 (executes the real `public/sw.js` in a Node vm with a fake Cache API and fake network), `pwa-guards.test.ts` 13, `seed-conformance.test.ts` 15, `seed-script.test.ts` 12 (executes `scripts/seed-firestore.mjs` as a child process against a mocked `fetch`, fake HOME and temporary working directory), `docs-drift.test.ts` 10. Tests found and fixed three real defects before delivery: an encoded-path hole in the worker's static allowlist, three seed reports with `updatedAt` earlier than `syncedAt`, and (by the T6 guard) a client component reading `process.env`. Mutation checks: 13 deliberate breakages (worker deny list, `/dashboard` caching, redirected responses, Authorization handling, a push handler, edits to the two pinned Firebase files, fabricated AI provenance in the seed, PATCH instead of create, accounts on by default, a shadcn claim, the `/sw.js` header, an FCM helper call) were each caught by at least one test, and every file was restored.
HTTP checks against `next start` (placeholder env): `/sw.js` 200 with `Cache-Control: no-cache, no-store, must-revalidate`, JS content type and `nosniff`, byte-identical to the repository file; `/manifest.webmanifest` 200 `application/manifest+json`, parses, 3 icons; `/offline.html`, the three icons, `/RapidAID%20logo.png` and the unchanged `/firebase-messaging-sw.js` all 200; `/home` HTML contains the manifest link and `theme-color`, its response has `Vary: rsc, ...` (the worker's lookups use `ignoreVary`), no cookie, no `no-store`; other files do not receive the `/sw.js` header. `/api/alerts` returned 500 under placeholder env (no Admin credentials), so the live public GET was not checked.
**Not run (needs the owner, a browser, Firebase or Vercel):** real-browser install, offline reload and DevTools cache inspection; Lighthouse; Gemini Nano; the rules emulator (not touched by T8); any live Firestore write, including the seed against a real project (no development project or emulator was available, and production writes were forbidden); the live `createDocument` 409 behaviour; Vercel deployment and its headers; real-device checks.

### 23.10 Security and compatibility notes
No rules, index, config, dependency, env or credential change. The worker cannot read or store `/api`, auth, Firestore or tile traffic and ignores credentialed requests. Responder pages are never stored. The only new response header is on `/sw.js`. Old browsers without service workers are unaffected. `skipWaiting` is safe because caches are static-only. Cache Components: no `Date.now()` in render, `viewport` export is static. Seeded alerts use the known issuer label "Administrator" (the public projection falls back to "Responder" for unknown labels) and the title prefix `[DEMO]`.

### 23.11 Owner steps, limitations and open items
Owner: apply the patch on a branch; run the commands in `POST_T8_HANDOFF.md`/the implementation report; run `DEMO_CHECKLIST.md` section 5 in desktop Chrome against `npm run build` + `npm start`; seed only a development project (none was available to the agent, so no live write test, no emulator run, no browser, no Vercel check was performed); add the real demo-video link to the README after recording; merge and redeploy Vercel (no environment variable, dependency, rule or index change). Not verified by the agent: real-browser install and offline reload, Lighthouse, DevTools cache inspection, the live Firestore response to a duplicate `createDocument` (documented as 409), deployed Vercel header behaviour. Limits: first visit offline impossible, and the first online visit only installs the worker (a page is stored when it is loaded under the worker's control, so each cached page needs one further online load; inherent to service workers, not verified in a real browser); maps blank offline; no push; no rate limiting; old seed documents (`rep-...`, `alert-001`...) are not cleaned up. FCM/push remains future work (own plan; see 23.5). *(2026-12-30: T8 is merged and the README video link exists. The browser and deployment checks remain unconfirmed.)*

## 24. FCM phase: approved plan and records

### 24.1 Approved decisions (owner, 2026-12-30)
1. Firebase Installation IDs (FIDs) only. No legacy registration-token APIs (`getToken`, `deleteToken`, `token` targets).
2. Push for `warning` and `critical` only; `info` stays feed-only. Region-label-only alerts stay feed-only.
3. Coordinates rounded to 0.01 degrees; strict `isWithinAlert`; no extra radius tolerance.
4. 60-day device staleness limit; 5 devices per user; 2,000 recipients per alert with truncation reported honestly; a location older than 30 days shows an update reminder and is not excluded for that reason.
5. Audience: citizens, medical, rescue and admin, each on their existing page or dashboard.
6. No cancellation push in v1; the feed must reflect cancellations.
7. App Check protects the subscription endpoint if the production App Check configuration is confirmed working. Existing enforcement is never weakened.
8. Three iterations: FCM-0 (security and documentation), FCM-1 (subscription, permission UX, service worker), FCM-2 (targeting and sending).

Every iteration delivers the patch and the updated Markdown files, keeps earlier records, and claims no check that was not performed. Spark and Vercel Hobby only.

### 24.2 FCM-0 record (2026-12-30)
**Baseline:** GitHub `main` at `7ac1d9107ce0499af44ab34e4aa3f58626d1e913`. A first patch (`RAPIDAID_FCM0.patch`) failed on the owner's checkout, which was still at `08840e1` and had not yet fetched the newer commits.

**Files:** `documentation.md` (published test passwords removed; offline claims corrected), `README.md` (offline and demo-video wording corrected), `DEMO_CHECKLIST.md` (post-hackathon wording), `POST_T8_HANDOFF.md` (status, video, password and deadline items), this file. No source, test, configuration, rule, index or dependency change.

**Confirmed facts:** the owner changed the four test-account passwords (owner-confirmed; not tested by the agent). PR #11 is merged with merge commit `08840e1` (also read from the public GitHub API). T8 production deployment and verification are unconfirmed.

**Limitations:** the old passwords remain in Git history (not rewritten, by instruction). Account activity during the exposure was not audited by the agent. The README video was not viewed.

### 24.3 FID registration and service-worker investigation (2026-12-30)
**SDK source (`@firebase/messaging` 0.13.3, from `firebase` 13.3.0):**
- `RegisterOptions.serviceWorkerRegistration` exists and `register()` uses a supplied registration.
- Without one, `register()` itself registers `/firebase-messaging-sw.js` at `/firebase-cloud-messaging-push-scope` (no trailing slash) and waits for it to be active. It never looks up or touches the `/` registration.
- The SDK's FID-change handler calls `register()` with no options. After a reload this falls back to the default script URL (and, from the code, the default VAPID key if none was set in that page session).
- `register()` requests permission itself if it is `default`.
- `unregister()` deletes the server-side registration but does not remove the browser push subscription.
- `getRegistration(scopeURL)` returns the closest matching registration, not only an exact one.

**Browser probe** (headless Chromium 141, `localhost`, real `public/sw.js` and `offline.html`, SDK 13.3.0, compat 13.3.0 test worker). Simulated: the push service (`pushManager`), `Notification.permission`, `showNotification`, and the Google Installations and FCM Registration endpoints.

| Check | Result |
|---|---|
| `register()` with no registration supplied | `/` keeps `sw.js`; FCM worker added at push scope; page still controlled by `sw.js` |
| `register()` with a supplied registration at push scope | Accepted |
| Synthetic push, visible tab controlled by `sw.js` | Page `onMessage` receives it; worker does not call `showNotification` |
| Synthetic push, no app tab | Worker background handler calls `showNotification` |
| Server stopped, both workers present | `/home` served by the shell; `/dashboard` shows the offline page |
| `getRegistration(pushScope)` with no FCM worker | Returns the `/` registration (unregistering it blindly would remove the shell) |
| Unregister only the FCM worker | `/` unaffected |
| `register()` again within 7 days after that | Resolves, but creates no push subscription and makes no backend call (silent failure) |
| `unregister()` then `register()` | New subscription and backend call |
| Old helper call `register("/firebase-messaging-sw.js")` (no scope) | New script waits, then **replaces `sw.js`** once all tabs close |
| Worker registered with a query string, then SDK `register()` | SDK replaces it with the query-less script |
| Existing `firebase-messaging-sw.js` (compat 13.3.0 swapped in) | Fails to start: missing `apiKey` |

**Not verified:** real push delivery, the real permission prompt and notification display, notification clicks, Firefox, Safari/iOS, Android, production.

### 24.4 Technical decision
The separate-scope architecture is supported. Keep `sw.js` unchanged at `/`. Let the SDK register the FCM worker at its default URL and scope. A combined worker is not needed.

### 24.5 Revised FCM-1 architecture (awaiting owner approval)
**Registration**
- Call `register(messaging, { vapidKey })` with no `serviceWorkerRegistration`. Never register either path by hand.
- Set `onRegistered` before calling it. Call it only from an explicit click, or on app open when the person has opted in and permission is already `granted`.
- Before an automatic call, find the FCM registration by **exact** scope and check for a push subscription. If it is missing: `unregister()` (errors caught), then `register()`.

**Worker**
- Served at `/firebase-messaging-sw.js` with **no query string**. Public Firebase config is put into the script by a static route handler (`app/firebase-messaging-sw.js/route.ts`), replacing the file in `public/`, with a `no-cache` header. To verify in the build under Cache Components.
- Compat scripts matching the installed SDK are committed under `public/vendor/`, with a test that compares them byte-for-byte with `node_modules`. No CDN, no build step, no new dependency.
- Data-only messages. The background handler returns the `showNotification` promise. The server sends a destination key (`home`, `medical` or `rescue`; `home` for admin) taken from the verified role stored with the subscription; the worker maps it to a fixed path. No URL comes from the payload; no payload logging.

**Isolation**
- Remove the load-time `getMessaging()` call from `lib/firebase/config.ts`; messaging code is loaded lazily and only when needed.
- Teardown of the FCM worker uses browser APIs only (no lazy chunk), acts only on an exact scope match, and never blocks sign-out.
- App-wide foreground listener for opted-in browsers.

**Subscription, permission and roles**
- `pushSubscriptions/{sha256(FID)}`, server-only, written through `POST`/`DELETE /api/push/subscription` with verified ID token, App Check (if confirmed, 24.1 item 7), strict validation, rounding and the 5-device cap. Unsubscribe on sign-out and on account change.
- Opt-in card on `/home` (anonymous, victim), `/dashboard` (medical) and `/rescue` (rescue); admin uses whichever of these pages they are on.
- `users.fcmToken` removed from client-updatable fields in `firestore.rules`; existing data untouched. No index change.
- T7/T8 guard tests (hash pins, "no push" assertions, public script list, dependency and env checks) are replaced deliberately with new guards.
- The notification card stays hidden unless `NEXT_PUBLIC_FIREBASE_VAPID_KEY` is set; set it outside production until FCM-2.

**Owner steps for FCM-1:** generate the Web Push key pair; confirm the FCM Registration and Firebase Installations APIs are allowed; confirm whether production App Check works; deploy rules; test on real devices, preferably against a separate development project.

### 24.6 FCM-0 verification
Run by the agent on a clone of the repository:
- The patch passes `git apply --check` and applies on `7ac1d91`, including a CRLF checkout (`core.autocrlf=true`).
- `tsx --test tests/t8/docs-drift.test.ts`: all tests pass.
- No test-account password remains in any tracked file.
- Not run for this patch, because only Markdown changed: the rest of the test suite, TypeScript, the build, the rules emulator. No live Firebase, Vercel or device check.
