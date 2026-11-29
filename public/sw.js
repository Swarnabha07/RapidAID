/* global self, caches, module */
/**
 * RapidAID offline application shell (T8).
 *
 * WHAT THIS WORKER DOES
 *  - Keeps a small copy of the static application shell so the citizen pages can OPEN without a
 *    connection once this worker controls them: the first visit only installs the worker, and a page
 *    is stored when it is next loaded online under the worker's control.
 *  - That is all. Report data, alerts, accounts and every other piece of dynamic data come from
 *    Firestore's own persistent cache in the page, never from this worker.
 *
 * WHAT THIS WORKER NEVER DOES (guarded by tests/t8)
 *  - It never touches /api/*, /__/* (Firebase Auth helpers), non-GET requests, cross-origin
 *    requests (Firestore, Auth, Gemini, App Check, map tiles), requests that carry an
 *    Authorization header, React Server Component requests or Range requests.
 *  - It never stores a redirected, non-200, non-basic, no-store or private response.
 *  - It never caches /dashboard or /rescue pages (responder pages stay online-only).
 *  - It has no push, notification or Firebase code. The separate public/firebase-messaging-sw.js
 *    is NOT used by the app; see POST_T8_HANDOFF.md for why the two must never share a scope.
 *
 * FAIL-SAFE DESIGN: a request is handled only when it matches an explicit allowlist below. For
 * everything else the fetch handler does nothing and the browser behaves exactly as if no
 * worker existed.
 *
 * Disabling it later: replace this file with a worker that calls self.registration.unregister()
 * and deletes every "rapidaid-" cache (see POST_T8_HANDOFF.md).
 */
"use strict";

var VERSION = "v1";
var CACHE_PREFIX = "rapidaid-";
var SHELL_CACHE = CACHE_PREFIX + "shell-" + VERSION;
var STATIC_CACHE = CACHE_PREFIX + "static-" + VERSION;
var CURRENT_CACHES = [SHELL_CACHE, STATIC_CACHE];

var OFFLINE_URL = "/offline.html";
/** Precached at install; served cache-first. */
var PRECACHE_URLS = [OFFLINE_URL, "/icons/icon-192.png"];
/** Pages whose static HTML shell may be stored and replayed when the network fails. */
var CACHED_PAGES = ["/", "/home", "/login"];
/** Small public images used by the shell; network-first, cached copy only when offline. */
var PUBLIC_ASSETS = ["/RapidAID logo.png", "/logo.svg"];
/** Never handled, even if a later change widened the allowlists by mistake. */
var DENY_PREFIXES = ["/api/", "/__/"];
var DENY_PATHS = ["/api", "/sw.js", "/firebase-messaging-sw.js"];
var STATIC_PREFIX = "/_next/static/";
var MAX_STATIC_ENTRIES = 150;

/**
 * Decides how a request is handled. Pure: takes plain data so it can be tested without a browser.
 * Returns one of: "pass", "page", "page-offline-only", "static", "shell-asset", "public-asset".
 *   input: { method, mode, url, origin, hasAuthorization, hasRsc, hasRange }
 */
function classifyRequest(input) {
  if (!input || input.method !== "GET") return "pass";
  var url;
  try {
    url = new URL(input.url);
  } catch {
    return "pass";
  }
  if (url.origin !== input.origin) return "pass";
  if (url.protocol !== "https:" && url.protocol !== "http:") return "pass";

  var path = url.pathname;
  for (var i = 0; i < DENY_PREFIXES.length; i++) {
    if (path.indexOf(DENY_PREFIXES[i]) === 0) return "pass";
  }
  if (DENY_PATHS.indexOf(path) !== -1) return "pass";
  // Encoded dots, slashes or backslashes can make a server resolve a different path than the one
  // matched here; none of the legitimate shell URLs contains them.
  if (/%2e|%2f|%5c/i.test(path)) return "pass";

  // Private / framework-internal / partial requests are never replayed.
  if (input.hasAuthorization || input.hasRsc || input.hasRange) return "pass";
  if (url.searchParams.has("_rsc")) return "pass";

  if (input.mode === "navigate") {
    return CACHED_PAGES.indexOf(path) !== -1 ? "page" : "page-offline-only";
  }

  if (path.indexOf(STATIC_PREFIX) === 0) return "static";

  var decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return "pass";
  }
  if (PRECACHE_URLS.indexOf(decoded) !== -1) return "shell-asset";
  if (PUBLIC_ASSETS.indexOf(decoded) !== -1) return "public-asset";
  return "pass";
}

/** True when a response may be stored. Conservative: anything unusual is not stored. */
function isCacheable(response, kind) {
  if (!response || response.status !== 200) return false;
  if (response.type !== "basic" || response.redirected) return false;
  var headers = response.headers;
  var cacheControl = (headers && headers.get("cache-control")) || "";
  if (/no-store|private/i.test(cacheControl)) return false;
  if (headers && headers.get("set-cookie")) return false;
  var vary = (headers && headers.get("vary")) || "";
  if (vary.indexOf("*") !== -1) return false;
  if (kind === "page") {
    var type = (headers && headers.get("content-type")) || "";
    if (type.toLowerCase().indexOf("text/html") !== 0) return false;
  }
  return true;
}

function pageKey(pathname) {
  return new Request(self.location.origin + pathname);
}

function putIfCacheable(cacheName, request, response, kind) {
  if (!isCacheable(response, kind)) return Promise.resolve();
  var copy = response.clone();
  return caches
    .open(cacheName)
    .then(function (cache) {
      return cache.put(request, copy);
    })
    .catch(function () {
      /* a full or blocked cache must never break the page */
    });
}

function trimCache(cacheName, max) {
  return caches
    .open(cacheName)
    .then(function (cache) {
      return cache.keys().then(function (keys) {
        var excess = keys.length - max;
        var jobs = [];
        for (var i = 0; i < excess; i++) jobs.push(cache.delete(keys[i]));
        return Promise.all(jobs);
      });
    })
    .catch(function () {});
}

function offlineFallback() {
  return caches
    .open(SHELL_CACHE)
    .then(function (cache) {
      return cache.match(OFFLINE_URL, { ignoreVary: true });
    })
    .then(function (hit) {
      return hit || Response.error();
    });
}

/** Network first. The cached copy is used ONLY when the network request fails. */
function handlePage(request, kind) {
  var path = new URL(request.url).pathname;
  var key = pageKey(path);
  return fetch(request)
    .then(function (response) {
      if (kind === "page") {
        // Not awaited: storing must never delay the page.
        putIfCacheable(SHELL_CACHE, key, response, "page");
      }
      return response;
    })
    .catch(function () {
      if (kind !== "page") return offlineFallback();
      return caches
        .open(SHELL_CACHE)
        .then(function (cache) {
          return cache.match(key, { ignoreVary: true });
        })
        .then(function (hit) {
          return hit || offlineFallback();
        });
    });
}

/** Hashed build files never change, so a stored copy is always correct. */
function handleStatic(request) {
  return caches
    .open(STATIC_CACHE)
    .then(function (cache) {
      return cache.match(request).then(function (hit) {
        if (hit) return hit;
        return fetch(request).then(function (response) {
          putIfCacheable(STATIC_CACHE, request, response, "static").then(function () {
            return trimCache(STATIC_CACHE, MAX_STATIC_ENTRIES);
          });
          return response;
        });
      });
    })
    .catch(function () {
      return fetch(request);
    });
}

function handleShellAsset(request) {
  return caches
    .open(SHELL_CACHE)
    .then(function (cache) {
      return cache.match(request).then(function (hit) {
        return hit || fetch(request);
      });
    })
    .catch(function () {
      return fetch(request);
    });
}

function handlePublicAsset(request) {
  return fetch(request)
    .then(function (response) {
      putIfCacheable(SHELL_CACHE, request, response, "asset");
      return response;
    })
    .catch(function () {
      return caches
        .open(SHELL_CACHE)
        .then(function (cache) {
          return cache.match(request);
        })
        .then(function (hit) {
          return hit || Response.error();
        });
    });
}

function precache() {
  return caches.open(SHELL_CACHE).then(function (cache) {
    return cache.addAll(
      PRECACHE_URLS.map(function (u) {
        return new Request(self.location.origin + u, { cache: "reload" });
      }),
    );
  });
}

function dropOldCaches() {
  return caches.keys().then(function (names) {
    return Promise.all(
      names
        .filter(function (n) {
          // Only this worker's own, outdated caches. Foreign caches are never touched.
          return n.indexOf(CACHE_PREFIX) === 0 && CURRENT_CACHES.indexOf(n) === -1;
        })
        .map(function (n) {
          return caches.delete(n);
        }),
    );
  });
}

self.addEventListener("install", function (event) {
  // Safe to activate immediately: the caches hold static files only and are versioned.
  event.waitUntil(
    precache().then(function () {
      return self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    dropOldCaches().then(function () {
      return self.clients.claim();
    }),
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  var kind = classifyRequest({
    method: request.method,
    mode: request.mode,
    url: request.url,
    origin: self.location.origin,
    hasAuthorization: request.headers.has("authorization"),
    hasRsc: request.headers.has("rsc") || request.headers.has("next-router-state-tree"),
    hasRange: request.headers.has("range"),
  });
  if (kind === "pass") return; // not ours: the browser handles it normally

  if (kind === "page" || kind === "page-offline-only") {
    event.respondWith(handlePage(request, kind));
  } else if (kind === "static") {
    event.respondWith(handleStatic(request));
  } else if (kind === "shell-asset") {
    event.respondWith(handleShellAsset(request));
  } else if (kind === "public-asset") {
    event.respondWith(handlePublicAsset(request));
  }
});

// Test hook only: `module` does not exist inside a real service worker.
if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    VERSION: VERSION,
    CACHE_PREFIX: CACHE_PREFIX,
    SHELL_CACHE: SHELL_CACHE,
    STATIC_CACHE: STATIC_CACHE,
    OFFLINE_URL: OFFLINE_URL,
    PRECACHE_URLS: PRECACHE_URLS,
    CACHED_PAGES: CACHED_PAGES,
    PUBLIC_ASSETS: PUBLIC_ASSETS,
    MAX_STATIC_ENTRIES: MAX_STATIC_ENTRIES,
    classifyRequest: classifyRequest,
    isCacheable: isCacheable,
  };
}
