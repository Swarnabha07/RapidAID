/**
 * T8 - executes the REAL public/sw.js in a Node vm sandbox with a fake Cache API and a fake
 * network. Proves what the worker does and, more importantly, what it never does.
 * No browser, no Firebase.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SRC = readFileSync("public/sw.js", "utf8");
const ORIGIN = "https://app.example";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

interface FakeResponseInit {
  status?: number;
  type?: string;
  redirected?: boolean;
  headers?: Record<string, string>;
  tag?: string;
}

function resp(init: FakeResponseInit = {}): Any {
  const r: Any = {
    status: init.status ?? 200,
    ok: (init.status ?? 200) >= 200 && (init.status ?? 200) < 300,
    type: init.type ?? "basic",
    redirected: init.redirected ?? false,
    headers: new Headers(init.headers ?? { "content-type": "text/html; charset=utf-8" }),
    tag: init.tag ?? "net",
  };
  r.clone = () => ({ ...r, clone: r.clone });
  return r;
}

function keyOf(req: Any): string {
  return typeof req === "string" ? new URL(req, ORIGIN).href : req.url;
}

function makeEnv() {
  const store = new Map<string, Map<string, Any>>();
  const net = {
    online: true,
    calls: [] as string[],
    routes: new Map<string, () => Any>(),
  };
  const state = { skipWaiting: 0, claim: 0 };
  const handlers: Record<string, (e: Any) => void> = {};

  const fakeFetch = async (req: Any) => {
    const url = keyOf(req);
    net.calls.push(url);
    if (!net.online) throw new TypeError("network down");
    const route = net.routes.get(new URL(url).pathname);
    return route ? route() : resp({ status: 404 });
  };

  const openCache = (name: string) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = store.get(name)!;
    return {
      async match(req: Any) {
        return m.get(keyOf(req));
      },
      async put(req: Any, res: Any) {
        m.set(keyOf(req), res);
      },
      async addAll(reqs: Any[]) {
        for (const r of reqs) {
          const res = await fakeFetch(r);
          if (!res.ok) throw new TypeError("addAll failed");
          m.set(keyOf(r), res);
        }
      },
      async keys() {
        return [...m.keys()].map((url) => ({ url }));
      },
      async delete(req: Any) {
        return m.delete(typeof req === "string" ? req : req.url);
      },
    };
  };

  const fakeCaches = {
    open: async (name: string) => openCache(name),
    keys: async () => [...store.keys()],
    delete: async (name: string) => store.delete(name),
  };

  const sandbox: Any = {
    module: { exports: {} },
    URL,
    Request,
    Response,
    Headers,
    Promise,
    fetch: fakeFetch,
    caches: fakeCaches,
    self: {
      location: { origin: ORIGIN },
      addEventListener: (type: string, h: (e: Any) => void) => {
        handlers[type] = h;
      },
      skipWaiting: async () => {
        state.skipWaiting += 1;
      },
      clients: {
        claim: async () => {
          state.claim += 1;
        },
      },
    },
  };
  vm.createContext(sandbox);
  vm.runInContext(SRC, sandbox);
  return { sw: sandbox.module.exports as Any, handlers, store, net, state };
}

function fetchEvent(path: string, o: { method?: string; mode?: string; headers?: Record<string, string>; origin?: string } = {}) {
  const ev: Any = {
    request: {
      url: `${o.origin ?? ORIGIN}${path}`,
      method: o.method ?? "GET",
      mode: o.mode ?? "cors",
      headers: new Headers(o.headers ?? {}),
    },
    responded: undefined as Any,
    respondWith(p: Any) {
      ev.responded = Promise.resolve(p);
    },
  };
  return ev;
}

const classify = (sw: Any, over: Record<string, unknown>) =>
  sw.classifyRequest({
    method: "GET",
    mode: "cors",
    url: `${ORIGIN}/`,
    origin: ORIGIN,
    hasAuthorization: false,
    hasRsc: false,
    hasRange: false,
    ...over,
  });

const allKeys = (store: Map<string, Map<string, Any>>) => [...store.values()].flatMap((m) => [...m.keys()]);

// --------------------------------------------------------------------------------------------
// classifyRequest
// --------------------------------------------------------------------------------------------

test("classify: API, Firebase Auth helper, worker files and the manifest are never handled", () => {
  const { sw } = makeEnv();
  for (const mode of ["cors", "navigate", "same-origin"]) {
    for (const p of ["/api/alerts", "/api/reports/abc", "/api/sweep", "/api", "/__/auth/handler", "/sw.js", "/firebase-messaging-sw.js"]) {
      assert.equal(classify(sw, { url: `${ORIGIN}${p}`, mode }), "pass", `${mode} ${p}`);
    }
  }
  assert.equal(classify(sw, { url: `${ORIGIN}/manifest.webmanifest` }), "pass");
});

test("classify: non-GET requests are never handled", () => {
  const { sw } = makeEnv();
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
    assert.equal(classify(sw, { method, url: `${ORIGIN}/home`, mode: "navigate" }), "pass", method);
    assert.equal(classify(sw, { method, url: `${ORIGIN}/_next/static/a.js` }), "pass", method);
  }
});

test("classify: cross-origin requests (Firestore, Auth, Gemini, map tiles, look-alike hosts) are never handled", () => {
  const { sw } = makeEnv();
  for (const url of [
    "https://firestore.googleapis.com/google.firestore.v1.Firestore/Listen/channel",
    "https://identitytoolkit.googleapis.com/v1/accounts:lookup",
    "https://tile.openstreetmap.org/12/2930/1700.png",
    "https://app.example.evil.test/home",
    "http://app.example/home",
    "https://app.example:8443/home",
  ]) {
    assert.equal(classify(sw, { url, mode: "navigate" }), "pass", url);
    assert.equal(classify(sw, { url }), "pass", url);
  }
});

test("classify: Authorization, RSC, Range and ?_rsc requests are never handled", () => {
  const { sw } = makeEnv();
  assert.equal(classify(sw, { url: `${ORIGIN}/_next/static/a.js`, hasAuthorization: true }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/home`, mode: "navigate", hasAuthorization: true }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/home`, mode: "navigate", hasRsc: true }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/_next/static/a.js`, hasRange: true }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/home?_rsc=1abc`, mode: "navigate" }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/home?_rsc=1abc` }), "pass");
});

test("classify: only /, /home and /login are cached pages; every other navigation gets the offline fallback only", () => {
  const { sw } = makeEnv();
  assert.deepEqual([...sw.CACHED_PAGES], ["/", "/home", "/login"]);
  for (const p of ["/", "/home", "/login", "/home?x=1", "/login?next=%2Fhome"]) {
    assert.equal(classify(sw, { url: `${ORIGIN}${p}`, mode: "navigate" }), "page", p);
  }
  for (const p of ["/dashboard", "/dashboard/x", "/rescue", "/rescue/x", "/ai-check", "/unknown", "/home/", "/HOME"]) {
    assert.equal(classify(sw, { url: `${ORIGIN}${p}`, mode: "navigate" }), "page-offline-only", p);
  }
});

test("classify: static build files, shell assets and public images; everything else passes", () => {
  const { sw } = makeEnv();
  assert.equal(classify(sw, { url: `${ORIGIN}/_next/static/chunks/abc.js` }), "static");
  assert.equal(classify(sw, { url: `${ORIGIN}/_next/static/media/marker.png` }), "static");
  assert.equal(classify(sw, { url: `${ORIGIN}/offline.html` }), "shell-asset");
  assert.equal(classify(sw, { url: `${ORIGIN}/icons/icon-192.png` }), "shell-asset");
  assert.equal(classify(sw, { url: `${ORIGIN}/RapidAID%20logo.png` }), "public-asset");
  assert.equal(classify(sw, { url: `${ORIGIN}/logo.svg` }), "public-asset");
  for (const p of ["/_next/image?url=%2Fa.png&w=64&q=75", "/_next/data/x.json", "/_next/static", "/random.js", "/icons/icon-512.png", "/favicon.ico"]) {
    assert.equal(classify(sw, { url: `${ORIGIN}${p}` }), "pass", p);
  }
});

test("classify: path tricks cannot smuggle an API path into the static allowlist", () => {
  const { sw } = makeEnv();
  for (const p of ["/_next/static/../api/alerts", "/_next/static/%2e%2e/api/alerts", "/_next/static/..%2fapi%2falerts", "//api/alerts", "/%61pi/alerts"]) {
    assert.equal(classify(sw, { url: `${ORIGIN}${p}` }), "pass", p);
  }
  assert.equal(classify(sw, { url: "not a url" }), "pass");
  assert.equal(classify(sw, { url: `${ORIGIN}/%E0%A4%A` }), "pass");
});

// --------------------------------------------------------------------------------------------
// isCacheable
// --------------------------------------------------------------------------------------------

test("isCacheable: only plain 200 same-origin responses are stored", () => {
  const { sw } = makeEnv();
  assert.equal(sw.isCacheable(resp(), "page"), true);
  assert.equal(sw.isCacheable(resp({ headers: { "content-type": "application/javascript" } }), "static"), true);
  const no = (init: FakeResponseInit, kind = "page") => assert.equal(sw.isCacheable(resp(init), kind), false, JSON.stringify(init));
  no({ status: 404 });
  no({ status: 500 });
  no({ status: 206 });
  no({ status: 304 });
  no({ redirected: true });
  no({ type: "opaque" });
  no({ type: "opaqueredirect" });
  no({ type: "cors" });
  no({ type: "error" });
  no({ headers: { "content-type": "text/html", "cache-control": "no-store" } });
  no({ headers: { "content-type": "text/html", "cache-control": "private, max-age=0" } });
  no({ headers: { "content-type": "text/html", "set-cookie": "a=b" } });
  no({ headers: { "content-type": "text/html", vary: "*" } });
  no({ headers: { "content-type": "application/json" } }); // a page must be HTML
  assert.equal(sw.isCacheable(null, "page"), false);
  assert.equal(sw.isCacheable(undefined, "static"), false);
});

// --------------------------------------------------------------------------------------------
// install / activate
// --------------------------------------------------------------------------------------------

test("install: precaches exactly the offline page and one icon, then skips waiting", async () => {
  const { handlers, net, store, state } = makeEnv();
  net.routes.set("/offline.html", () => resp());
  net.routes.set("/icons/icon-192.png", () => resp({ headers: { "content-type": "image/png" } }));
  let waited: Any;
  handlers.install({ waitUntil: (p: Any) => (waited = p) });
  await waited;
  assert.equal(state.skipWaiting, 1);
  assert.deepEqual([...(store.get("rapidaid-shell-v1")?.keys() ?? [])].sort(), [`${ORIGIN}/icons/icon-192.png`, `${ORIGIN}/offline.html`]);
  assert.equal(store.has("rapidaid-static-v1"), false);
});

test("install: a failed precache fails the install and does not skip waiting", async () => {
  const { handlers, state } = makeEnv(); // no routes => 404
  let waited: Any;
  handlers.install({ waitUntil: (p: Any) => (waited = p) });
  await assert.rejects(waited);
  assert.equal(state.skipWaiting, 0);
});

test("activate: removes only outdated rapidaid- caches and claims clients", async () => {
  const { handlers, store, state } = makeEnv();
  for (const n of ["rapidaid-shell-v0", "rapidaid-static-v0", "rapidaid-shell-v1", "rapidaid-static-v1", "firebase-messaging-x", "workbox-precache", "other-app"]) {
    store.set(n, new Map());
  }
  let waited: Any;
  handlers.activate({ waitUntil: (p: Any) => (waited = p) });
  await waited;
  assert.deepEqual([...store.keys()].sort(), ["firebase-messaging-x", "other-app", "rapidaid-shell-v1", "rapidaid-static-v1", "workbox-precache"]);
  assert.equal(state.claim, 1);
});

// --------------------------------------------------------------------------------------------
// fetch
// --------------------------------------------------------------------------------------------

test("fetch: requests the worker does not own are left completely alone", async () => {
  const { handlers, net, store } = makeEnv();
  net.routes.set("/api/alerts", () => resp({ headers: { "content-type": "application/json" } }));
  const events = [
    fetchEvent("/api/alerts"),
    fetchEvent("/api/alerts", { mode: "navigate" }),
    fetchEvent("/api/reports", { method: "POST" }),
    fetchEvent("/_next/static/a.js", { headers: { authorization: "Bearer x" } }),
    fetchEvent("/home", { mode: "navigate", headers: { rsc: "1" } }),
    fetchEvent("/dashboard", { headers: { "next-router-state-tree": "x" } }),
    fetchEvent("/", { origin: "https://firestore.googleapis.com" }),
    fetchEvent("/__/auth/handler", { mode: "navigate" }),
    fetchEvent("/firebase-messaging-sw.js"),
    fetchEvent("/sw.js"),
  ];
  for (const ev of events) {
    handlers.fetch(ev);
    assert.equal(ev.responded, undefined, ev.request.url);
  }
  assert.equal(net.calls.length, 0);
  assert.equal(allKeys(store).length, 0);
});

test("fetch: nothing under /api or carrying credentials ever reaches any cache", async () => {
  const { handlers, net, store } = makeEnv();
  net.routes.set("/api/alerts", () => resp());
  net.routes.set("/home", () => resp());
  net.routes.set("/_next/static/a.js", () => resp({ headers: { "content-type": "application/javascript" } }));
  for (const ev of [
    fetchEvent("/api/alerts"),
    fetchEvent("/home", { mode: "navigate", headers: { authorization: "Bearer secret" } }),
    fetchEvent("/_next/static/a.js", { headers: { authorization: "Bearer secret" } }),
    fetchEvent("/home", { mode: "navigate" }),
    fetchEvent("/_next/static/a.js"),
  ]) {
    handlers.fetch(ev);
    if (ev.responded) await ev.responded;
  }
  await new Promise((r) => setTimeout(r, 20));
  const keys = allKeys(store);
  assert.ok(keys.length > 0, "the legitimate requests were cached");
  for (const k of keys) {
    assert.ok(!k.includes("/api"), k);
  }
  assert.deepEqual(keys.sort(), [`${ORIGIN}/_next/static/a.js`, `${ORIGIN}/home`]);
});

test("fetch page: network first, replays the stored copy only when the network fails", async () => {
  const { handlers, net, store } = makeEnv();
  net.routes.set("/home", () => resp({ tag: "v1" }));
  let ev = fetchEvent("/home", { mode: "navigate" });
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "v1");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.get("rapidaid-shell-v1")?.get(`${ORIGIN}/home`)?.tag, "v1");

  // online again with a NEWER page: the fresh one is served, never the stored one
  net.routes.set("/home", () => resp({ tag: "v2" }));
  ev = fetchEvent("/home", { mode: "navigate" });
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "v2");
  await new Promise((r) => setTimeout(r, 10));

  // offline: the last stored shell is replayed
  net.online = false;
  ev = fetchEvent("/home", { mode: "navigate" });
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "v2");
});

test("fetch page: error, redirected and non-HTML responses are returned but never stored, and never overwrite a good copy", async () => {
  const { handlers, net, store } = makeEnv();
  net.routes.set("/login", () => resp({ tag: "good" }));
  let ev = fetchEvent("/login", { mode: "navigate" });
  handlers.fetch(ev);
  await ev.responded;
  await new Promise((r) => setTimeout(r, 10));

  for (const bad of [resp({ status: 500, tag: "bad" }), resp({ redirected: true, tag: "bad" }), resp({ headers: { "content-type": "application/json" }, tag: "bad" }), resp({ headers: { "content-type": "text/html", "cache-control": "no-store" }, tag: "bad" })]) {
    net.routes.set("/login", () => bad);
    ev = fetchEvent("/login", { mode: "navigate" });
    handlers.fetch(ev);
    assert.equal((await ev.responded).tag, "bad"); // the browser still sees what the server sent
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(store.get("rapidaid-shell-v1")?.get(`${ORIGIN}/login`)?.tag, "good");
  }
});

test("fetch page: with no stored copy, offline shows the offline page; with nothing at all it is a network error", async () => {
  const { handlers, net, store } = makeEnv();
  net.online = false;
  let ev = fetchEvent("/home", { mode: "navigate" });
  handlers.fetch(ev);
  assert.equal((await ev.responded).type, "error");

  store.set("rapidaid-shell-v1", new Map([[`${ORIGIN}/offline.html`, resp({ tag: "offline-page" })]]));
  ev = fetchEvent("/home", { mode: "navigate" });
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "offline-page");
});

test("fetch: responder pages are never stored and fall back to the offline page only", async () => {
  const { handlers, net, store } = makeEnv();
  net.routes.set("/dashboard", () => resp({ tag: "dash" }));
  net.routes.set("/rescue", () => resp({ tag: "rescue" }));
  store.set("rapidaid-shell-v1", new Map([[`${ORIGIN}/offline.html`, resp({ tag: "offline-page" })]]));
  for (const p of ["/dashboard", "/rescue"]) {
    let ev = fetchEvent(p, { mode: "navigate" });
    handlers.fetch(ev);
    assert.ok(["dash", "rescue"].includes((await ev.responded).tag));
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(store.get("rapidaid-shell-v1")?.has(`${ORIGIN}${p}`), false);
    net.online = false;
    ev = fetchEvent(p, { mode: "navigate" });
    handlers.fetch(ev);
    assert.equal((await ev.responded).tag, "offline-page");
    net.online = true;
  }
});

test("fetch static: cache first, stores only good responses, and the cache is capped", async () => {
  const { handlers, net, store, sw } = makeEnv();
  let hits = 0;
  net.routes.set("/_next/static/a.js", () => {
    hits += 1;
    return resp({ headers: { "content-type": "application/javascript" }, tag: `a${hits}` });
  });
  for (let i = 0; i < 2; i += 1) {
    const ev = fetchEvent("/_next/static/a.js");
    handlers.fetch(ev);
    await ev.responded;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(hits, 1, "second request is served from the cache");

  net.routes.set("/_next/static/bad.js", () => resp({ status: 500, tag: "bad" }));
  const ev = fetchEvent("/_next/static/bad.js");
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "bad");
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.get("rapidaid-static-v1")?.has(`${ORIGIN}/_next/static/bad.js`), false);

  const over = sw.MAX_STATIC_ENTRIES + 10;
  for (let i = 0; i < over; i += 1) {
    net.routes.set(`/_next/static/c${i}.js`, () => resp({ headers: { "content-type": "application/javascript" } }));
    const e = fetchEvent(`/_next/static/c${i}.js`);
    handlers.fetch(e);
    await e.responded;
    await new Promise((r) => setTimeout(r, 2));
  }
  await new Promise((r) => setTimeout(r, 30));
  assert.ok((store.get("rapidaid-static-v1")?.size ?? 0) <= sw.MAX_STATIC_ENTRIES);
});

test("fetch public asset: network first, stored copy used only when offline", async () => {
  const { handlers, net } = makeEnv();
  net.routes.set("/RapidAID%20logo.png", () => resp({ headers: { "content-type": "image/png" }, tag: "logo1" }));
  let ev = fetchEvent("/RapidAID%20logo.png");
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "logo1");
  await new Promise((r) => setTimeout(r, 10));
  net.routes.set("/RapidAID%20logo.png", () => resp({ headers: { "content-type": "image/png" }, tag: "logo2" }));
  ev = fetchEvent("/RapidAID%20logo.png");
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "logo2");
  await new Promise((r) => setTimeout(r, 10));
  net.online = false;
  ev = fetchEvent("/RapidAID%20logo.png");
  handlers.fetch(ev);
  assert.equal((await ev.responded).tag, "logo2");
});
