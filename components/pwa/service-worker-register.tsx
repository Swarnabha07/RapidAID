"use client";

import { useEffect } from "react";

/**
 * T8 - registers the offline-shell service worker (public/sw.js).
 *
 *  - Production builds only: the server layout passes `enabled`, because client components may not
 *    read server environment (tests/t6 guard). In development a worker would fight hot reloading.
 *  - Scope "/" and `updateViaCache: "none"` so a new /sw.js is always fetched from the network.
 *  - Failure is silent and harmless: the app works exactly as before without a worker.
 *  - This is the ONLY app-level service-worker registration. It never registers
 *    firebase-messaging-sw.js and implements no push (see POST_T8_HANDOFF.md).
 */
export function ServiceWorkerRegister({ enabled = false }: { enabled?: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    if (!("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .catch(() => {
          /* offline shell is optional; nothing to report */
        });
    };

    if (document.readyState === "complete") {
      register();
      return;
    }
    window.addEventListener("load", register, { once: true });
    return () => window.removeEventListener("load", register);
  }, [enabled]);

  return null;
}
