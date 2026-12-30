# RapidAID

**Disaster response triage and coordination — built for the moment connectivity fails.**

Submission for #BuildHybridAI 2026 | Platform: Web (Chrome)

---

## 1. The Problem

When disaster strikes — floods, earthquakes, cyclones — two things fail at the same time: infrastructure, and the networks people rely on to ask for help. Cell towers go down or get overloaded. Victims can't reach responders. Responders can't see who needs what, where, or how urgently.

Most disaster-response software assumes a stable internet connection. That assumption breaks exactly when it matters most.

## 2. Our Solution

**RapidAID** is a web app that lets people report emergencies (medical, water, shelter, missing persons) over **intermittent or no connectivity**, and routes those reports to the right responders after they sync. The app must already be open, or its page stored by the offline shell; a saved report reaches no responder until a connection returns.

Where it helps, it uses **Firebase AI Logic's hybrid inference** as an optional, advisory helper in the full report form: Gemini Nano in supported desktop Chrome is tried first, and cloud Gemini is used otherwise. The person always confirms or overrides the suggestion. Saving and sending a report never depends on AI.

Offline capability is the product's core value, not a fallback mode: reports are saved on the device first and sent when a connection returns. AI is an optional layer on top; duplicate detection and escalation are rule-based server processing, not AI.

## 3. How We Used Firebase AI Logic

| Scenario | What runs | Why |
|---|---|---|
| Person asks for a suggestion in the full report form, on supported desktop Chrome with Latin-script text | **On-device Gemini Nano** suggests a category, urgency, language and optional English translation | Works without a network round trip once the model is present; nothing leaves the device |
| Non-Latin text (Bengali, Hindi, …), a phone, an unavailable model, or an on-device failure | **Cloud Gemini** through Firebase AI Logic (Gemini Developer API free tier, App Check) | The on-device model accepts only a few Latin-script languages and is not available everywhere |
| One-tap SOS, Quick Start, duplicate linking, escalation | **No AI** | These must work instantly and predictably; duplicates and escalation are rule-based server processing |

The suggestion panel shows which source produced a suggestion. Reports are never stored as AI-processed (`processedBy` stays `"manual"`), and there is no ⚡/☁ badge on reports.

Firebase AI Logic is called directly in the client (Web SDK) for on-device inference, with automatic cloud fallback configured through the same SDK when on-device confidence is low or the device doesn't support local inference.

**Implementation status (T3).** The hybrid AI module lives in `lib/ai/` and is advisory only: it returns a validated suggestion (category, urgency, language, optional English translation, an explicitly stated people count, and a model-estimated confidence) that a person must confirm. Chrome's on-device model is tried first for Latin-script text; Bengali, Hindi and other non-Latin text goes to cloud Gemini (`gemini-3.5-flash-lite`, free tier) through Firebase AI Logic, protected by App Check. If AI is unavailable, offline, rate-limited or slow, the manual options always work. Reports are never stored as AI-processed (`processedBy` stays `manual`). The source badge (on-device or cloud) is shown transiently and only reflects what the SDK reports. The free-text report form that uses this module is T4; until then the admin-only `/ai-check` page exercises it. Not a diagnosis. Authorized human review required.

## 4. Features

### User App
- **Submit a report** (text) — saved on the device first, even offline, and sent when a connection returns; an optional AI suggestion (category, urgency, translation) that the person confirms
- **SOS button** — one-tap emergency flag; skips the form, captures GPS location, automatically marked critical; never uses AI
- **Free-text input in any language** — the optional AI suggestion can include an English translation; non-Latin text is sent to cloud Gemini
- **Offline queueing** — reports are stored by Firestore's offline persistence and sent once the app is open with a connection. Once the minimal service-worker shell is active (installed on the first online visit; each page is stored on its next online load), the home and sign-in pages also open offline
- **Status tracker** — "Received → In Progress → Help Dispatched" visibility for the person who filed the report
- **Public alert feed** — alerts published by responders (evacuation zones, shelter locations, danger updates) that every signed-in user can read on the home page. It is a feed, not push: nothing is sent to devices, and on an offline device it shows only alerts received earlier, labelled as possibly out of date

### Medical Dashboard
- Live, urgency-sorted queue of medical-category reports
- Mark reports in-progress / resolved
- **Auto-escalation** — a critical case left unresolved past a set time window automatically bumps priority (critical after 10 minutes, high after 20 minutes without acknowledgement; high becomes critical) and is recorded in the audit trail

### Rescue / Coordination Dashboard
- Live, urgency-sorted queue of shelter, rescue, and missing-person reports
- Likely duplicates (same category, within 30 minutes and 0.5 km) are linked by the server only when unambiguous, grouped under their primary report with a counter and a "Show all" option; uncertain cases go to human review; SOS reports are never linked
- Mark reports in-progress / resolved
- Same auto-escalation logic as the Medical dashboard
- Publish public alerts to the User app's alert feed and cancel them (every responder, any severity; feed only, no push)

## 5. Value Proposition

- **For victims:** a way to record a request for help without a signal: the report is saved on the device and sent when the app is next open with a connection. Until it is sent, no responder has received it.
- **For responders:** a single, prioritized, de-duplicated view of need across a disaster zone, instead of fragmented calls, texts, and rumors.
- **For organizations (NGOs, hospitals, rescue coordination):** faster triage, fewer missed critical cases (via auto-escalation), and a structured record of every request for after-action review.

## 6. Architecture

```
┌─────────────────┐
│   User App       │  Next.js + React (installable, offline shell)
│  (Web / Chrome)   │
└────────┬─────────┘
         │
         ▼
┌──────────────────────────────┐
│     Firebase AI Logic          │
│  ┌─────────────┐  ┌──────────┐ │
│  │ Gemini Nano  │  │  Cloud    │ │
│  │ (on-device)  │→│  Gemini   │ │
│  │ supported    │  │ fallback  │ │
│  └─────────────┘  └──────────┘ │
└────────────┬───────────────────┘
             │
             ▼
     ┌───────────────┐
     │   Firestore     │  (offline persistence + real-time sync)
     └───────┬────────┘
             │
   ┌─────────┼─────────┐
   ▼         ▼         ▼
User App  Medical    Rescue
Feed      Dashboard  Dashboard
```

**Offline flow:** Report submitted → saved in Firestore's offline persistence (IndexedDB) on the device → the app says it is saved on the device → sent to Firestore when connectivity returns and the app is open → the rule-based server sweep links duplicates and escalates overdue reports → routed to the relevant dashboard. An optional AI suggestion, when requested, happens before submission and is confirmed by the person.

## 7. Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS |
| AI | Firebase AI Logic: Gemini Nano (on-device, supported desktop Chrome) with cloud Gemini fallback; advisory only |
| Database | Firestore (offline persistence, real-time sync) |
| Auth | Firebase Authentication. Roles (victim / medical / rescue / admin) are signed custom claims, provisioned by an administrator with `scripts/set-role.mjs`; never self-assigned |
| Security | Firebase App Check |
| Offline / PWA | Firestore offline persistence for data; a hand-written service worker (`public/sw.js`) caching only the static app shell; web app manifest. No `next-pwa`, no new dependency |
| Alerts | Firestore alert feed written by server routes (`/api/alerts`). Push notifications / Firebase Cloud Messaging are **not implemented** |
| Automation | Next.js server route `/api/system/sweep` (Admin SDK) called by cron-job.org every 5 minutes, with a dashboard backup trigger. Spark plan: no Cloud Functions. |
| Maps | Leaflet + OpenStreetMap tiles (citizen report location picker and the read-only responder incident maps) |
| Hosting | Vercel (frontend), Firebase (backend services) |

## 8. Scope & Responsible Use

RapidAID is a **routing and triage tool for human responders** — it never makes medical decisions, never tells a user "help is coming," and never replaces professional judgment. Its job is to structure and prioritize information so human teams can act faster. All demo data used in our video and repository is simulated; no real victim data is used.

**Access control.** New accounts are always citizens. Only a trusted administrator can grant a responder or admin role (`node scripts/set-role.mjs`, Firebase Admin SDK). Firestore rules and server routes read the role only from the signed token claim. Citizens create reports directly in Firestore (offline-capable) in the initial `received` state only; responders change reports exclusively through authenticated server routes (`PATCH /api/reports/[id]`) that enforce dashboard ownership and valid status transitions and record the responder's verified UID.

## 8A. Public alerts (T7)

Responders publish **public alerts** to an alert feed that every signed-in user can read. T7 is the feed only: **there are no push notifications and no FCM** (deferred beyond T7), so nothing is sent to devices and RapidAID never claims an alert was delivered.

- **Who can publish / cancel:** any responder (medical, rescue, admin) can publish an alert of any severity (`info`, `warning`, `critical`) and cancel any alert. The server checks the role claim on every request. Alerts cannot be edited after publishing.
- **Routes:** `POST /api/alerts` (publish, responder), `PATCH /api/alerts/[id]` with `{"action":"cancel","reason"?}` (cancel, responder, idempotent), and `GET /api/alerts` (public, at most 50 active alerts, allowlisted fields, `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`). Browsers never write alerts to Firestore.
- **Public vs private data:** `alerts/{alertId}` is public and holds the alert text, severity, area, optional circle, `geoCells`, `active`, a role label (`issuedBy`, e.g. "Medical responder"), `createdAt` and `expiresAt`. The creator's UID and name, and who cancelled and why, live only in the server-only `alertAudit/{alertId}` collection (no client access; Firestore's default deny applies).
- **Limits:** title 3-120 characters, message 3-1000, area label up to 120, plain text only (control characters are rejected), request body at most 8 KB. Duration 15 minutes to 7 days (default 24 hours; the form offers 1 h, 6 h, 24 h, 72 h, 7 days). Radius 0.1-25 km.
- **Geographic targeting:** a circle (coordinates + radius, given together) is stored with `geoCells`, ids `g{latIdx}_{lngIdx}` on a 0.2-degree grid that cover the circle's bounding box (longitude span widens with latitude; the antimeridian wraps; circles touching a pole or needing more than 64 cells are rejected). An alert with only an area label has no circle and is **feed-only**. The feed never hides an alert because of where you are; distance is shown only if you press "Show distance from my location".
- **Idempotent publishing:** the dialog sends a `requestId`; the alert id is derived from the verified UID and the `requestId`, so a retry returns the existing alert instead of creating another.
- **Offline behaviour:** Firestore's persistent cache can show only the alerts this device received while it was online. An offline device cannot receive new alerts, and cached alerts are labelled as possibly out of date. "No active alerts" never means there is no danger.
- **Deployment:** no new environment variable, dependency, index or rule is needed (the existing single-field `expiresAt` index serves the query; `alertAudit` is covered by default deny). Redeploy the application only.

## 8B. Offline shell and installability (T8)

- **Files:** `public/manifest.webmanifest`, `public/icons/*`, `public/sw.js`, `public/offline.html`, registered by `components/pwa/service-worker-register.tsx` (production builds only).
- **Cached:** the static HTML shell of `/`, `/home` and `/login`, hashed `/_next/static/**` build files, two small public images and the offline page. Network first: when online, the live page always wins; the stored copy is used only when the network fails.
- **Never cached or intercepted:** `/api/*`, Firebase Auth helper paths, Firestore and every other cross-origin request, requests with an `Authorization` header, non-GET and Range requests, React Server Component requests, the responder pages (`/dashboard`, `/rescue`), and any response that is not a plain `200` (redirects, `no-store`, `private`, cookies). Map tiles are not cached.
- **Data is separate:** reports and alerts offline come from Firestore's persistent cache with its own "possibly out of date" labelling. The worker cannot present stale alerts as current.
- **Limits:** a device must open RapidAID online first, and the first online visit only installs the worker, so each page needs one further online load before it is stored; maps are blank offline; the offline page cannot confirm that help was requested.
- **Push:** not implemented. `public/firebase-messaging-sw.js` is not registered by the app and must never be registered at the same scope as `sw.js` (see `POST_T8_HANDOFF.md`).

## 8C. Demo data

`scripts/seed-firestore.mjs` (data in `scripts/seed-data.mjs`) seeds clearly labelled simulated records into a **development** Firebase project: create-only, ids prefixed `seed-`, canonical schemas, fictional Kolkata coordinates, no AI provenance and no photos. It does not touch Authentication accounts, claims or `users` documents unless `SEED_CREATE_TEST_USERS=yes` is set (new accounts only). Use `SEED_DRY_RUN=yes` first. `DEMO_CHECKLIST.md` lists the demonstration steps.

### Test accounts

For demoing or QA there is one account per role. Passwords are not published in this repository; the owner keeps them privately.

| Role | Email |
|---|---|
| Victim / citizen | `victim@rapidaid.test` |
| Medical | `medic@rapidaid.test` |
| Rescue | `rescue@rapidaid.test` |
| Admin | `admin@rapidaid.test` |

Passwords published in earlier versions of this file have been changed (owner-confirmed). The old values remain in Git history and must never be reused.


## 9. Setup & Running Locally

```bash
# Clone the repo
git clone <repo-url>
cd rapidaid

# Install dependencies
npm install

# Set up environment variables
cp .env.example .env.local
# Add your Firebase project config (the App Check debug token is registered in the console, see below)

# Run locally
npm run dev
```

**Firebase project setup required:**
1. Create a Firebase project, enable Firestore, Authentication, App Check, and Firebase AI Logic (Gemini Developer API or Vertex AI backend).
2. Enable App Check with the **reCAPTCHA Enterprise** provider (production domain only) and register a debug token for localhost (open `/ai-check` as an admin, click *Get AI suggestion* once and copy the token from the browser console). Enforce App Check for Firebase AI Logic only, never for Firestore or Authentication.
3. Stay on the **Spark** plan and the Gemini Developer API free tier (no billing account, no Cloud Functions). Auto-escalation and duplicate processing use the Next.js server route `POST /api/system/sweep` plus an external HTTP cron (cron-job.org, `CRON_SECRET`), implemented in T6 (not real-time; needs the escalation index deployed).
4. Deploy Firestore security rules and indexes from the repo (`firebase deploy --only firestore`).
