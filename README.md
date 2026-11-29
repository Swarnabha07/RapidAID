<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0F2027,50:203A43,100:2C5364&height=230&section=header&text=RapidAID&fontSize=75&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Disaster%20Response%20That%20Works%20When%20Nothing%20Else%20Does&descAlignY=60&descSize=19" width="100%" alt="RapidAID animated header"/>

<br/>

[![Typing SVG](https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=21&pause=1200&color=2C5364&center=true&vCenter=true&width=800&lines=Disaster+response%2C+reimagined.;AI-powered+emergency+triage.;Offline+first.+Cloud+enhanced.;Faster+coordination.+Smarter+response.)](https://git.io/typing-svg)

<br/>

<img src="https://img.shields.io/badge/Firebase%20AI%20Logic-FFCA28?style=for-the-badge&logo=firebase&logoColor=black" alt="Firebase AI Logic"/>
<img src="https://img.shields.io/badge/Gemini%20Nano-4285F4?style=for-the-badge&logo=google&logoColor=white" alt="Gemini Nano"/>
<img src="https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=next.js&logoColor=white" alt="Next.js"/>
<img src="https://img.shields.io/badge/Firestore-FFA611?style=for-the-badge&logo=firebase&logoColor=white" alt="Firestore"/>
<img src="https://img.shields.io/badge/Tailwind%20CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS"/>

<br/><br/>

<img src="https://img.shields.io/badge/Hackathon-%23BuildHybridAI%202026-8B5CF6?style=flat-square" alt="Hackathon"/>
<img src="https://img.shields.io/badge/Platform-Web%20%2F%20Chrome-22C55E?style=flat-square" alt="Platform"/>
<img src="https://img.shields.io/badge/Architecture-Hybrid%20AI-0EA5E9?style=flat-square" alt="Hybrid AI"/>
<img src="https://img.shields.io/badge/License-Apache%202.0-blue?style=flat-square" alt="License"/>

<br/>

**Turning disconnected communities into connected emergency response networks.**

</div>

---

## 🌊 The Problem

> When disaster strikes, **two things fail together** — infrastructure and the communication networks people depend on to ask for help.

Cell towers become overloaded or collapse. Victims struggle to reach emergency responders. Response teams lose visibility into who needs assistance, where they are, and how urgently they need it.

Most disaster-response applications assume reliable internet connectivity — precisely the assumption that fails during emergencies.

**RapidAID is designed around a different reality: connectivity cannot be guaranteed when lives are at stake.**

## ⚡ The Idea

<div align="center">

### One platform. Two AI environments. Continuous response.

<img width="378" height="492" alt="Signal Restored_ Cloud AI Workflow" src="https://github.com/user-attachments/assets/941104fc-5f47-409f-a8dd-98631ce599d9" />


</div>

RapidAID processes emergency reports locally using **Gemini Nano on supported devices**, providing immediate classification and triage without requiring a cloud connection.

When connectivity becomes available, reports synchronize with Firebase, where **Cloud Gemini through Firebase AI Logic** can offer optional suggestions in the report form. Duplicate detection and escalation are performed by rule-based server processing (not by AI); AI summaries are not implemented yet.

This isn't hybrid AI merely as an optimization. It's hybrid AI as the foundation of the entire system.

Because during a disaster, offline operation isn't an edge case — it's a necessity.

## 🎬 Demo Video

<div align="center">

### Watch RapidAID in Action

[![RapidAID Demo Video](https://img.shields.io/badge/▶_WATCH_THE_RAPIDAID_DEMO-FF0000?style=for-the-badge&logo=youtube&logoColor=white)](https://www.youtube.com/watch?v=YOUR_VIDEO_ID)

**YouTube Demo:** [Watch the full demonstration](https://www.youtube.com/watch?v=YOUR_VIDEO_ID)

</div>

---

## 🧭 How It Works

<div align="center">

<img width="380" height="508" alt="RapidAID Emergency Response Workflow" src="https://github.com/user-attachments/assets/63bc51cd-eee7-432c-b78d-1790243cbb3b" />


</div>

### The workflow

1. **Report:** Users submit an emergency report through text, voice, or the SOS button.
2. **Analyze:** On-device AI identifies the emergency category and urgency.
3. **Confirm:** The application provides immediate local feedback.
4. **Store:** Reports are added to the local offline queue.
5. **Synchronize:** Stored reports are uploaded when connectivity returns.
6. **Enhance:** Optional cloud AI suggestions in the form; the server links unambiguous duplicates and sends uncertain ones to human review.
7. **Coordinate:** Medical and rescue teams receive updated, prioritized information.
8. **Track:** Users can follow the progress of their submitted reports.

---

## 🧩 Features

<table>
<tr>
<td width="33%" valign="top">

### 🧍 User Application

- 📝 Emergency report submission
- 🆘 One-tap SOS with GPS and voice
- 🌐 Multi-language input
- 📶 Offline report queue
- 🔄 Automatic synchronization
- 📍 Emergency status tracking
- 🔔 Public alert feed (published by responders; offline shows only previously received alerts)

</td>
<td width="33%" valign="top">

### 🩺 Medical Dashboard

- 📊 Live emergency queue
- 🚑 Urgency-based prioritization
- ✅ Update case status
- ⏱️ Critical-case escalation
- 🧠 AI-generated case summaries
- 📋 Medical response coordination

</td>
<td width="33%" valign="top">

### 🚨 Rescue Dashboard

- 🗺️ Rescue and shelter overview
- 📍 Location-based reports
- 🔁 Duplicate report detection
- ⏱️ Automatic escalation
- 📣 Publish and cancel public alerts (feed only, no push)
- 🤝 Rescue team coordination

</td>
</tr>
</table>

---

## 🛰️ Why Hybrid AI?

RapidAID combines local intelligence with cloud-based reasoning to maintain functionality across different connectivity conditions.

<div align="center">

| Capability | ⚡ On-device AI | ☁️ Cloud AI |
|:---|:---:|:---:|
| Works without internet | ✅ | ❌ |
| Instant local processing | ✅ | — |
| Emergency classification | ✅ | ✅ |
| Urgency identification | ✅ | ✅ |
| Complex multi-report analysis | Limited | ✅ |
| Duplicate report merging | Limited | ✅ |
| Cross-report summarization | ❌ | ✅ |
| Cloud-wide coordination | ❌ | ✅ |

</div>

### ⚡ On-device Intelligence

- Processes supported emergency inputs locally.
- Provides immediate classification and urgency tagging.
- Reduces dependency on network availability.
- Keeps basic triage available during connectivity failures.

### ☁️ Cloud Intelligence

- Analyzes complex or ambiguous reports.
- (Duplicate detection is rule-based server processing, not AI: same category, within 30 minutes and 0.5 km, with human review for uncertain cases.)
- Combines related emergency information.
- Generates structured case summaries.
- Supports centralized responder coordination.

**Every report can display its processing state — ⚡ On-device or ☁ Cloud-enhanced — making the hybrid architecture visible to users and responders.**

---

## 🏗️ System Architecture

<img width="1600" height="900" alt="rapidaid_architecture_workflow" src="https://github.com/user-attachments/assets/04aa2724-d6f3-4d92-ab38-b00aa4dc18ec" />


### Architecture principles

- **Offline-first:** Core reporting functionality remains accessible without internet connectivity.
- **Hybrid intelligence:** Local and cloud inference serve different processing requirements.
- **Real-time synchronization:** Firestore distributes updates to connected dashboards.
- **Role-based access:** Users, medical personnel, and rescue teams receive appropriate permissions.
- **Resilient coordination:** Locally stored reports can synchronize when a connection becomes available.

---

## 🛠️ Technology Stack

<div align="center">

<img src="https://skillicons.dev/icons?i=nextjs,react,tailwind,firebase,vercel,typescript" alt="Technology stack icons"/>

<br/><br/>

</div>

| Layer | Technology |
|:---|:---|
| **Frontend** | Next.js, React, TypeScript |
| **Styling** | Tailwind CSS, shadcn/ui |
| **Animations** | Framer Motion |
| **AI — On-device** | Gemini Nano / supported device AI runtime |
| **AI — Cloud** | Firebase AI Logic, Cloud Gemini |
| **Database** | Cloud Firestore |
| **Authentication** | Firebase Authentication |
| **Security** | Firebase App Check, Firestore Security Rules |
| **Offline Support** | Firestore offline persistence (IndexedDB write queue). Service worker / PWA app shell: planned (T8) |
| **Notifications** | Firebase Cloud Messaging |
| **Backend Automation** | Next.js server route `POST /api/system/sweep` (duplicate processing + automatic escalation), triggered by an external cron (cron-job.org) with the responder dashboards as backup. No Cloud Functions. |
| **Maps** | Leaflet + OpenStreetMap tiles (citizen report location picker and the read-only responder incident maps) |
| **Configuration** | Firebase Remote Config |
| **Deployment** | Vercel, Firebase |

---

## 🚀 Getting Started

Follow these steps to run RapidAID locally.

### 1. Clone the repository

```bash
git clone https://github.com/<your-org>/rapidaid.git

cd rapidaid
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Create a `.env.local` file in the project root.

```env
NEXT_PUBLIC_FIREBASE_API_KEY=your_api_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_project.firebasestorage.app
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

# AI (T3): cloud model used when on-device Gemini Nano is unavailable (free tier)
NEXT_PUBLIC_GEMINI_MODEL=gemini-3.5-flash-lite

# App Check (T3): reCAPTCHA Enterprise SITE key for the production domain only.
# Leave empty on localhost: the App Check debug provider is used there.
NEXT_PUBLIC_APPCHECK_RECAPTCHA_SITE_KEY=
```

No Gemini API key is used. Firebase AI Logic calls go through your Firebase project (Spark plan, Gemini Developer API free tier). Server-only Admin credentials are described in `.env.example`. `NEXT_PUBLIC_*` values are inlined at build time, so redeploy after changing them.

### 4. Start the development server

```bash
npm run dev
```

Open your browser:

```text
http://localhost:3000
```

### 5. Build for production

```bash
npm run build
```

---

<details>
<summary><b>🔥 Firebase Project Configuration</b></summary>

<br/>

1. Create a project in the [Firebase Console](https://console.firebase.google.com/).
2. Register your web application and configure the Firebase SDK.
3. Enable **Cloud Firestore**.
4. Configure **Firebase Authentication** and the required sign-in providers.
5. Configure **Firebase App Check** with the **reCAPTCHA Enterprise** provider for your production domain (never add `localhost` to the key). Register a debug token for localhost (run the app, open `/ai-check` as an admin, click *Get AI suggestion* once, copy the token printed in the browser console, add it under App Check -> Manage debug tokens). Enforce App Check for **Firebase AI Logic only**: never for Cloud Firestore or Authentication.
6. Set up **Firebase AI Logic** with the **Gemini Developer API** (free tier, no billing account). If your browser API key has an API allow-list, include the Firebase AI Logic and Firebase App Check APIs.
7. Push notifications / Firebase Cloud Messaging are **not** implemented (deferred beyond T7). Public alerts (T7) need no extra Firebase setting.
8. Automatic escalation and duplicate processing run on the free tier: the server route `POST /api/system/sweep`, called every 5 minutes by an external scheduler (cron-job.org) with `Authorization: Bearer <CRON_SECRET>` (a random secret of at least 32 characters, set only as a server environment variable in Vercel; if it is missing or too short the route is disabled). Open responder dashboards also trigger it as a backup. It is not real-time. Cloud Functions are **not** used.
   - Critical reports unacknowledged for 10 minutes and high reports unacknowledged for 20 minutes are escalated automatically (normal reports are not). Duplicates are linked only when the match is unambiguous (same category, within 30 minutes and 0.5 km); everything uncertain goes to human review, and SOS reports are never linked.
   - Deploy `firestore.indexes.json` before relying on the sweep: the escalation query needs the `(status, escalated, urgency, createdAt)` index and fails clearly without it.
9. Configure Firestore Security Rules and role-based permissions.
10. Deploy your Firebase configuration and backend resources.

For local development, configure the appropriate Firebase emulator or App Check debug settings.

**Note:** RapidAID stays on the Firebase **Spark** plan and the Gemini Developer API **free tier**. Do not link a billing account: it would end the Gemini free tier. Check current Firebase pricing and quotas before deployment.

For browser-based Gemini Nano integration, verify Chrome's built-in AI availability, supported device requirements, and API permissions. Gemini Nano is not universally available across all browsers and devices: it needs desktop Chrome, a one-time user-initiated model download, enough disk/GPU/RAM, and it only accepts a few Latin-script languages. RapidAID therefore sends Bengali, Hindi and any other non-Latin text straight to cloud Gemini, and phones fall back to cloud or manual input. AI output is only a suggestion that a person confirms; nothing is stored as AI-processed.

</details>

---

### 🔐 Roles and access control

- Every new account starts as **citizen (`victim`)**. The browser can never choose or change a role.
- **Medical, rescue and admin** roles are granted only by a trusted administrator, locally, with the Firebase Admin SDK:

  ```bash
  # needs a service-account JSON file (never commit it)
  GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json \
    node scripts/set-role.mjs --email responder@example.org --role medical

  node scripts/set-role.mjs --list   # review every elevated account
  ```

- The role lives in a signed **custom claim** on the user's ID token. Firestore Security Rules and the server API routes trust that claim only, never the editable `users/{uid}` document. After a role change the user must sign in again.
- Citizens create reports directly in Firestore (so offline persistence works), but only in the initial `received` state. **All responder actions** (acknowledge, assign, escalate, resolve) go through authenticated Next.js server routes that check the role, the dashboard, and the allowed status transition.
- Deploy the rules after pulling changes: `firebase deploy --only firestore:rules`.

---

### 📣 Public alerts (T7)

Responders publish **public alerts** to an alert feed that every signed-in user can read. T7 is the feed only: **there are no push notifications and no FCM** (deferred beyond T7), so nothing is sent to devices and RapidAID never claims an alert was delivered.

- **Who can publish / cancel:** any responder (medical, rescue, admin) can publish an alert of any severity (`info`, `warning`, `critical`) and cancel any alert. The server checks the role claim on every request. Alerts cannot be edited after publishing.
- **Routes:** `POST /api/alerts` (publish, responder), `PATCH /api/alerts/[id]` with `{"action":"cancel","reason"?}` (cancel, responder, idempotent), and `GET /api/alerts` (public, at most 50 active alerts, allowlisted fields, `Cache-Control: public, s-maxage=30, stale-while-revalidate=60`). Browsers never write alerts to Firestore.
- **Public vs private data:** `alerts/{alertId}` is public and holds the alert text, severity, area, optional circle, `geoCells`, `active`, a role label (`issuedBy`, e.g. "Medical responder"), `createdAt` and `expiresAt`. The creator's UID and name, and who cancelled and why, live only in the server-only `alertAudit/{alertId}` collection (no client access; Firestore's default deny applies).
- **Limits:** title 3-120 characters, message 3-1000, area label up to 120, plain text only (control characters are rejected), request body at most 8 KB. Duration 15 minutes to 7 days (default 24 hours; the form offers 1 h, 6 h, 24 h, 72 h, 7 days). Radius 0.1-25 km.
- **Geographic targeting:** a circle (coordinates + radius, given together) is stored with `geoCells`, ids `g{latIdx}_{lngIdx}` on a 0.2-degree grid that cover the circle's bounding box (longitude span widens with latitude; the antimeridian wraps; circles touching a pole or needing more than 64 cells are rejected). An alert with only an area label has no circle and is **feed-only**. The feed never hides an alert because of where you are; distance is shown only if you press "Show distance from my location".
- **Idempotent publishing:** the dialog sends a `requestId`; the alert id is derived from the verified UID and the `requestId`, so a retry returns the existing alert instead of creating another.
- **Offline behaviour:** Firestore's persistent cache can show only the alerts this device received while it was online. An offline device cannot receive new alerts, and cached alerts are labelled as possibly out of date. "No active alerts" never means there is no danger.
- **Deployment:** no new environment variable, dependency, index or rule is needed (the existing single-field `expiresAt` index serves the query; `alertAudit` is covered by default deny). Redeploy the application only.

---

## 🧯 Scope & Responsible Use

RapidAID is designed as an **emergency information routing and coordination platform for human responders**.

It does not:

- Make autonomous medical decisions.
- Replace doctors, emergency personnel, or rescue professionals.
- Guarantee that emergency assistance will arrive.
- Replace official emergency communication channels.
- Treat AI-generated urgency classifications as verified medical diagnoses.

AI-generated classifications and summaries are intended to assist human responders, not replace their professional judgment.

All demonstration data should be simulated. Do not publish real victim information, private location data, or sensitive emergency records in the repository or demo video.

---

## 👥 Team

<div align="center">

| Team Member | Responsibility |
|:---|:---|
| **Swarnabha Banerjee** | Backend, AI Logic and API integration |
| **Abhirup Sarkar** | Front-end, Security and Code Fixes |
| **Rana Pratap Roy** | Backend, Firestore and Authentication |
| **Snehasish Saha** | Dashboards, UI and Demo |

</div>

---

## 📄 License

This project is licensed under the **Apache License 2.0**.

See the [`LICENSE`](./LICENSE) file for more information.

---

<div align="center">

### 🌍 Technology That Responds When It Matters Most.

**Built for [#BuildHybridAI 2026](https://firebasehybridaihackathon.devpost.com/)** 🔥

<br/>

<img src="https://img.shields.io/badge/BUILT%20WITH-FIREBASE%20%2B%20GEMINI-203A43?style=for-the-badge&logo=google&logoColor=white" alt="Built with Firebase and Gemini"/>

<br/><br/>

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:2C5364,50:203A43,100:0F2027&height=130&section=footer&animation=fadeIn" width="100%" alt="Animated footer"/>

</div>
