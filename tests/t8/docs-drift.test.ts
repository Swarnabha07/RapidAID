/**
 * T8 - guards against documentation drift: removed technologies must not reappear, AI / offline /
 * notification claims must stay honest, and the handoff files must match the repository.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const README = read("README.md");
const DOC = read("documentation.md");
const BOTH: [string, string][] = [["README.md", README], ["documentation.md", DOC]];

test("technologies the project does not use are not claimed", () => {
  for (const [name, text] of BOTH) {
    assert.doesNotMatch(text, /shadcn/i, name);
    assert.doesNotMatch(text, /framer motion/i, name);
    assert.doesNotMatch(text, /remote config/i, name);
    assert.doesNotMatch(text.replace(/No `next-pwa`/g, ""), /next-pwa/i, name);
    assert.doesNotMatch(text, /Gemini Nano 4/i, name);
  }
});

test("the stack that IS used is stated (Leaflet, hand-written service worker, manifest)", () => {
  for (const [name, text] of BOTH) {
    assert.match(text, /Leaflet/, name);
    assert.match(text, /public\/sw\.js/, name);
    assert.match(text, /manifest/i, name);
  }
});

test("AI claims stay advisory: no AI triage, summaries, merging or processing badges", () => {
  for (const [name, text] of BOTH) {
    assert.doesNotMatch(text, /AI-powered emergency triage/i, name);
    assert.doesNotMatch(text, /AI-generated case summaries/i, name);
    assert.doesNotMatch(text, /Generates structured case summaries/i, name);
    assert.doesNotMatch(text, /Duplicate report merging/i, name);
    assert.doesNotMatch(text, /Every report can display its processing state/i, name);
    assert.doesNotMatch(text, /classified by category and urgency on-device/i, name);
    assert.doesNotMatch(text, /entirely offline|completely offline|works fully offline/i, name);
    assert.doesNotMatch(text, /\bvoice (note|capture|input)\b/i, name);
  }
  assert.match(README, /processedBy: "manual"/);
  assert.match(DOC, /processedBy.*"manual"/);
  assert.match(README, /AI case summaries are not implemented/);
});

test("push notifications are stated as NOT implemented and nothing claims FCM is used", () => {
  assert.match(README, /\*\*Notifications\*\* \| Not implemented/);
  assert.doesNotMatch(README, /\| \*\*Notifications\*\* \| Firebase Cloud Messaging/);
  assert.match(DOC, /not implemented/i);
  for (const [name, text] of BOTH) {
    assert.doesNotMatch(text, /push notifications? (are|is) (sent|delivered|supported)/i, name);
    assert.doesNotMatch(text, /alerts? (was|were|is|are) delivered to/i, name);
  }
});

test("offline wording is honest about the shell's limits", () => {
  for (const [name, text] of BOTH) {
    assert.match(text, /never (touches|cached or intercepted)/i, name);
    assert.match(text, /\/api\/\*/, name);
    assert.match(text, /maps are blank offline|Map tiles are not cached/i, name);
    assert.match(text, /first online visit/i, name);
    assert.match(text, /reload once|second online load|next online load|further online load/i, name);
  }
});

test("the README no longer links a placeholder demo video", () => {
  assert.doesNotMatch(README, /YOUR_VIDEO_ID/);
  assert.match(README, /DEMO_CHECKLIST\.md/);
});

test("handoff housekeeping: T8 handoff retired, post-T8 handoff and demo checklist present", () => {
  assert.equal(existsSync("T8_HANDOFF.md"), false);
  assert.equal(existsSync("T7_HANDOFF.md"), false);
  assert.equal(existsSync("POST_T8_HANDOFF.md"), true);
  assert.equal(existsSync("DEMO_CHECKLIST.md"), true);
  assert.equal(existsSync("AGENT_IMPLEMENTATION_CONTEXT.md"), true);
});

test("context file reflects reality: T7 merged, T8 recorded, Leaflet not described as missing", () => {
  const ctx = read("AGENT_IMPLEMENTATION_CONTEXT.md");
  assert.match(ctx, /\| T7 — Alerts \(M1-M4, M6\) \| \*\*Completed/);
  assert.match(ctx, /\n## 23\. T8/);
  assert.doesNotMatch(ctx, /NOT installed[^\n]*Leaflet/i);
  assert.doesNotMatch(ctx, /Starting point: `T8_HANDOFF\.md`/);
  assert.match(ctx, /POST_T8_HANDOFF\.md/);
});

test("handoff and checklist contain no credentials, tokens or keys", () => {
  for (const f of ["POST_T8_HANDOFF.md", "DEMO_CHECKLIST.md", "AGENT_IMPLEMENTATION_CONTEXT.md", "README.md", "documentation.md"]) {
    const t = read(f);
    assert.doesNotMatch(t, /AIza[0-9A-Za-z_-]{20,}/, f);
    assert.doesNotMatch(t, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, f);
    assert.doesNotMatch(t, /Bearer\s+ey[0-9A-Za-z_-]{10,}/, f);
    assert.doesNotMatch(t, /\bya29\.[0-9A-Za-z_-]{20,}/, f);
    assert.doesNotMatch(t, /(password|passwd)\s*[:=]\s*["']?[A-Za-z0-9!@#$%^&*_-]{8,}/i, f);
  }
});

test("the demo checklist keeps its safety rules", () => {
  const t = read("DEMO_CHECKLIST.md");
  assert.match(t, /SEED_DRY_RUN/);
  assert.match(t, /development project/i);
  assert.match(t, /never[^\n]*production/i);
  assert.match(t, /no push|push is not implemented|not implemented/i);
  assert.match(t, /simulated/i);
});
