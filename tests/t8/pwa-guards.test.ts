/**
 * T8 static guards: PWA files, the single registration point, push isolation and honest wording.
 * Line endings are normalised so the tests behave the same on LF and CRLF checkouts.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const read = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const APP_CODE = [...walk("app"), ...walk("components"), ...walk("lib")];

function pngSize(path: string): { w: number; h: number } {
  const b = readFileSync(path);
  assert.equal(b.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${path} is a PNG`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

// --- service worker source ------------------------------------------------------------------

test("sw.js contains no push, notification, Firebase, remote or storage code", () => {
  // The literal path of the FCM worker appears once, in the deny list; everything else is checked.
  const code = stripComments(read("public/sw.js")).replace('"/firebase-messaging-sw.js"', "");
  for (const bad of [
    /importScripts/,
    /firebase/i,
    /gstatic/i,
    /pushManager/,
    /addEventListener\(\s*["']push["']/,
    /notificationclick/,
    /showNotification/,
    /\bNotification\b/,
    /XMLHttpRequest/,
    /indexedDB/,
    /localStorage/,
    /sessionStorage/,
    /https?:\/\//,
    /postMessage/,
    /sync["']/,
  ]) {
    assert.doesNotMatch(code, bad, String(bad));
  }
});

test("sw.js hard-denies /api, the Firebase Auth helper path and both worker files", () => {
  const code = read("public/sw.js");
  assert.match(code, /DENY_PREFIXES = \["\/api\/", "\/__\/"\]/);
  assert.match(code, /DENY_PATHS = \["\/api", "\/sw\.js", "\/firebase-messaging-sw\.js"\]/);
  assert.match(code, /if \(!input \|\| input\.method !== "GET"\) return "pass"/);
  assert.match(code, /url\.origin !== input\.origin/);
});

test("sw.js caches nothing but the three approved pages and never lists responder pages", () => {
  const code = stripComments(read("public/sw.js"));
  assert.match(code, /CACHED_PAGES = \["\/", "\/home", "\/login"\]/);
  assert.doesNotMatch(code, /["']\/dashboard/);
  assert.doesNotMatch(code, /["']\/rescue/);
});

// --- registration ---------------------------------------------------------------------------

test("the app registers exactly one shell worker (/sw.js); only messaging.ts may register the FCM worker", () => {
  const registrations = APP_CODE.flatMap((f) =>
    [...read(f).matchAll(/serviceWorker\s*\.register\(/g)].map(() => f.replace(/\\/g, "/")),
  ).sort();
  assert.deepEqual(registrations, ["components/pwa/service-worker-register.tsx", "lib/firebase/messaging.ts"]);
});

test("the shell registration is production-only, root-scoped and silent on failure", () => {
  const raw = read("components/pwa/service-worker-register.tsx");
  const src = stripComments(raw);
  assert.match(src, /if \(!enabled\) return;/);
  assert.doesNotMatch(src, /process\.env/, "client code reads no environment (tests/t6 guard)");
  assert.match(src, /\.register\("\/sw\.js", \{ scope: "\/", updateViaCache: "none" \}\)/);
  assert.doesNotMatch(src, /firebase-messaging/);
  assert.doesNotMatch(src, /console\./);
  assert.doesNotMatch(src, /Date\.now\(\)/);
  assert.doesNotMatch(src, /PushManager|Notification\./);
});

test("push stays unimplemented: nobody calls the FCM helpers and there is no push route or VAPID setting", () => {
  for (const f of APP_CODE) {
    if (f.replace(/\\/g, "/") === "lib/firebase/messaging.ts") continue;
    const src = read(f);
    assert.doesNotMatch(src, /requestPushPermissionAndSaveToken|subscribeToForegroundMessages/, f);
    assert.doesNotMatch(src, /VAPID/i, f);
  }
  const routes = walk("app/api").map((f) => f.replace(/\\/g, "/"));
  assert.equal(routes.filter((f) => /push|fcm|subscription|notification/i.test(f)).length, 0);
  assert.doesNotMatch(read(".env.example"), /VAPID/i);
});

test("shared-scope hazard stays documented where a future push task will see it", () => {
  for (const f of ["POST_T8_HANDOFF.md", "AGENT_IMPLEMENTATION_CONTEXT.md"]) {
    const doc = read(f);
    assert.match(doc, /firebase-cloud-messaging-push-scope/, f);
    assert.match(doc, /same scope/i, f);
  }
  const messaging = read("lib/firebase/messaging.ts");
  assert.match(messaging, /register\("\/firebase-messaging-sw\.js"\)/); // unchanged: still scope "/" by default
});

test("the layout links the manifest, the theme colour and mounts the registrar once", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /manifest: "\/manifest\.webmanifest"/);
  assert.match(layout, /themeColor: "#2d5bf0"/);
  assert.match(layout, /<ServiceWorkerRegister enabled=\{process\.env\.NODE_ENV === "production"\} \/>/);
  assert.equal((layout.match(/<ServiceWorkerRegister /g) ?? []).length, 1);
});

// --- manifest and icons ---------------------------------------------------------------------

test("manifest is valid, installable and points at real, correctly sized, square PNG icons", () => {
  const m = JSON.parse(read("public/manifest.webmanifest"));
  assert.equal(m.name, "RapidAID");
  assert.equal(m.short_name, "RapidAID");
  assert.equal(m.start_url, "/");
  assert.equal(m.scope, "/");
  assert.equal(m.id, "/");
  assert.equal(m.display, "standalone");
  assert.match(m.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(m.background_color, /^#[0-9a-f]{6}$/i);
  for (const banned of ["gcm_sender_id", "share_target", "shortcuts", "protocol_handlers", "related_applications", "file_handlers"]) {
    assert.equal(banned in m, false, banned);
  }
  assert.ok(Array.isArray(m.icons) && m.icons.length === 3);
  const purposes = m.icons.map((i: { sizes: string; purpose: string }) => `${i.sizes}:${i.purpose}`).sort();
  assert.deepEqual(purposes, ["192x192:any", "512x512:any", "512x512:maskable"]);
  for (const icon of m.icons as { src: string; sizes: string; type: string }[]) {
    assert.equal(icon.type, "image/png");
    assert.ok(icon.src.startsWith("/icons/"));
    const file = join("public", icon.src);
    assert.ok(existsSync(file), file);
    const { w, h } = pngSize(file);
    assert.equal(`${w}x${h}`, icon.sizes, file);
    assert.equal(w, h, "icons must be square");
    assert.ok(statSync(file).size < 100_000, `${file} stays small`);
  }
});

test("the manifest and precache list reference only files that exist", () => {
  assert.ok(existsSync("public/offline.html"));
  assert.ok(existsSync("public/icons/icon-192.png"));
  const sw = read("public/sw.js");
  for (const u of ['"/offline.html"', '"/icons/icon-192.png"']) assert.ok(sw.includes(u), u);
});

// --- offline page ---------------------------------------------------------------------------

test("offline.html is self-contained and makes no promise it cannot keep", () => {
  const html = read("public/offline.html");
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /https?:\/\//i);
  assert.doesNotMatch(html, /<link[^>]+href/i);
  assert.doesNotMatch(html, /@import/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /name="viewport"/);
  assert.match(html, /cannot confirm that help has been requested/i);
  assert.match(html, /may be out of date/i);
  for (const lie of [/help is (coming|on the way)/i, /\bdelivered\b/i, /responders (have|will) (been )?(notified|alerted)/i, /you are safe/i]) {
    assert.doesNotMatch(html, lie, String(lie));
  }
});

// --- headers --------------------------------------------------------------------------------

test("next.config.ts sends no-cache headers for /sw.js and nothing else changes", () => {
  const cfg = read("next.config.ts");
  assert.match(cfg, /source: "\/sw\.js"/);
  assert.match(cfg, /"Cache-Control", value: "no-cache, no-store, must-revalidate"/);
  assert.match(cfg, /"X-Content-Type-Options", value: "nosniff"/);
  assert.match(cfg, /cacheComponents: true/);
  assert.equal((cfg.match(/source:/g) ?? []).length, 1);
});

test("public holds only the approved files", () => {
  const files = readdirSync("public").sort();
  for (const required of ["sw.js", "offline.html", "manifest.webmanifest", "icons", "firebase-messaging-sw.js"]) {
    assert.ok(files.includes(required), required);
  }
  const scripts = files.filter((f) => /\.(js|mjs|cjs)$/.test(f)).sort();
  assert.deepEqual(scripts, ["firebase-messaging-sw.js", "sw.js"]);
  assert.deepEqual(readdirSync("public/icons").sort(), ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]);
});
