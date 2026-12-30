# RapidAID demo checklist (T8)

Executable steps for a live demonstration and for the desktop Chrome end-to-end check. (Written for the #BuildHybridAI hackathon, whose judging has ended; a recorded demo is linked from the README.) Everything here uses **simulated data only**. Nothing in this file contains a credential: test-account passwords come from your own password store.

## 0. Ground rules

- Use **simulated** data only. No real names, addresses, photos or locations in the app, the repository or the video.
- Seed **only a development project**. Never run the seed script against the production project (the script refuses the project named in `.firebaserc` unless you override it; do not override it).
- Never write test data to the production Firebase project for rehearsal. If you have no separate development project, skip seeding and create a couple of reports by hand, or use the Firebase emulator.
- Stay on Firebase Spark and the Gemini free tier. Do not link a billing account.
- **Say these limits out loud** (they are true): push is not implemented, so alerts appear only in the app; a device must open RapidAID online and reload once before the offline shell works (the first visit only installs it); maps are blank offline; AI only suggests and a person confirms; RapidAID never promises that help is coming.

## 1. One day before

1. Branch and build state (PowerShell, project root):
   ```powershell
   git status
   git log -1 --oneline
   npx tsc --noEmit
   $files = (Get-ChildItem -Recurse tests -Filter *.test.ts | Sort-Object FullName).FullName
   npx --yes tsx --test $files
   npm run build
   ```
   All must pass. Confirm the Vercel deployment is the commit you intend to demo.
2. Confirm the demo accounts (one citizen, one medical responder, one rescue responder, one admin) can sign in. Do not change them.
3. Confirm the cron sweep still runs every 5 minutes (cron-job.org shows HTTP 200).
4. Decide your browser: **desktop Chrome**, with the on-device model prepared if you want to show Gemini Nano (open `/ai-check` as admin, or the full report form, and use *Prepare on-device AI*; the page shows the real status). Phones use cloud or manual input.

## 2. Seeding demo data (development project only)

The seeded data is time-relative: seed **shortly before** the demo (within about 15 minutes).

```powershell
firebase login                                # once, with the account that owns the DEV project
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID = "<dev-project-id>"
$env:SEED_CONFIRM_PROJECT            = "<dev-project-id>"
$env:SEED_DRY_RUN                    = "yes"   # first: validate and print, write nothing
node scripts/seed-firestore.mjs
Remove-Item Env:SEED_DRY_RUN                   # then: write for real
node scripts/seed-firestore.mjs
```

- Shell variables win over `.env.local`. The output must say `Firebase project: <dev-project-id>`.
- Expected: 8 reports, 2 escalation-log entries, 3 alerts, 3 alert-audit records (16 documents). Re-running skips what exists; nothing is overwritten or deleted.
- Authentication accounts and `users` documents are **not** touched (opt-in only, and then only new accounts).
- Seeded records are marked: ids start with `seed-`, report text starts with `[DEMO DATA]`, alert titles with `[DEMO]`. Citizen accounts do not see the seeded reports (their owners are synthetic); responders do.
- Two seeded reports are deliberately unacknowledged so the sweep can demonstrate escalation: `seed-rep-med-002` (critical, escalates about 6 minutes after seeding) and `seed-rep-res-002` (high, about 8 minutes after seeding).
- There is no cleanup script by design. To remove demo data, delete the `seed-` documents by hand in the **development** project's console.

## 3. Pre-flight in desktop Chrome (15 minutes before)

Test the production build locally, because the service worker is registered by production builds only:

```powershell
npm run build
npm start        # http://localhost:3000
```

1. Open `http://localhost:3000` in a fresh Chrome profile or after *Application, Storage, Clear site data*.
2. DevTools, **Application, Manifest**: name RapidAID, no errors, three icons shown.
3. DevTools, **Application, Service workers**: `/sw.js` is *activated and running*, scope `/`.
4. Open `/home` while online, then **reload it once** (the first load installs the worker, the reload is the one that gets stored). Repeat for `/` and `/login` if you will show them offline. Then **Application, Cache storage**: `rapidaid-shell-v1` and `rapidaid-static-v1` exist. **No entry may contain `/api`.**
5. Optional: install the app from the address-bar install icon.

## 4. Demo run of show (about 6 minutes)

| # | Do | Expect |
|---|---|---|
| 1 | Landing page: show the response overview map | Interactive map with **fictional** Kolkata markers |
| 2 | `/home` as an anonymous visitor: open the full report form, describe an incident, request the AI suggestion | A suggestion labelled **On-device model** or **Cloud model**; you confirm or change each field; the report is still saved as manual |
| 3 | DevTools, Network, **Offline**. Submit a report | The app says it is **saved on this device**, not that it was received |
| 4 | Network back to **No throttling** | The report syncs; its status shows as received |
| 5 | Sign in as a medical responder: `/dashboard` | The new report is in the queue; seeded demo reports are visible; Escalation Watch shows the unacknowledged ones |
| 6 | Acknowledge, assign a unit, escalate one report | Status and activity trail update |
| 7 | Wait for a sweep (up to 5 minutes) | An unacknowledged seeded report is escalated automatically and logged |
| 8 | Sign in as a rescue responder: `/rescue` | Rescue queue; duplicate groups and review items if present |
| 9 | Publish a public alert with a map area | Appears on the citizen `/home` feed and bell |
| 10 | Cancel it | Disappears from the feed |
| 11 | As a citizen, go **Offline** and reload `/home` | The offline shell opens; alerts shown are **labelled possibly out of date** |
| 12 | Still offline, type `/dashboard` in the address bar (a full page load) | A plain offline page, not stale responder data |

Do not show or claim: push notifications, delivery confirmation, AI case summaries, voice notes, working maps while offline.

## 5. Desktop Chrome end-to-end verification (record the result of each line)

Run against `npm start` as in section 3. Mark each item Pass or Fail.

**PWA and offline shell**
- [ ] Manifest valid; installable (Lighthouse, Application, *Installability*, no blocking issue).
- [ ] `sw.js` served with `Cache-Control: no-cache, no-store, must-revalidate` (Network tab, response headers).
- [ ] After one online visit plus one reload of each, `/`, `/home` and `/login` reload while **Offline** and show the real pages.
- [ ] An un-cached page (for example `/dashboard`) shows the offline page while Offline.
- [ ] Cache storage never contains `/api`, `/__/`, Firestore or tile URLs.
- [ ] The very first online load of a page after *Clear site data* is NOT stored (expected): going Offline right after it shows the offline page, and after one more online load the real page appears.
- [ ] While online, a deployed change is visible after reload (network first, no stale shell).
- [ ] *Unregister* and *Clear site data* leave the app fully working without a worker.

**Functionality unchanged (T1 to T7)**
- [ ] Anonymous SOS creates a critical report; the app says only what is known.
- [ ] Full form works with Nano or cloud suggestion; manual entry works with AI unavailable.
- [ ] Offline report is queued and syncs after reconnect; no duplicate document is created.
- [ ] Responder actions (acknowledge, assign, escalate, resolve) work; wrong-role actions are refused.
- [ ] Sweep: automatic escalation and duplicate processing run; SOS reports are never merged.
- [ ] Alerts: publish (any severity), cancel, expiry, offline label.
- [ ] A citizen cannot read another citizen's reports or the private `alertAudit` data.

**Seed (development project)**
- [ ] Dry run prints 16 `would create` lines and writes nothing.
- [ ] Real run creates 16 documents; a second run skips all 16.
- [ ] Responders see the demo reports and alerts; the citizen account's own history is unaffected.
- [ ] A seeded alert can be cancelled from the responder panel.

## 6. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| No service worker in DevTools | You are on `npm run dev`. Use `npm run build` then `npm start`. |
| Old page after a deploy, offline only | Application, Service workers, *Unregister*, then *Clear site data*. |
| Seed refuses to run | Wrong or missing `SEED_CONFIRM_PROJECT`, or the project is the `.firebaserc` default. Use a development project. |
| Seed says Firebase login not found | Run `firebase login`. |
| No AI suggestion | Not on supported desktop Chrome or the model is not prepared: cloud or manual input still works. |
| Escalation did not happen | The sweep runs every 5 minutes; check the cron job and `CRON_SECRET`; responder dashboards also trigger it. |
