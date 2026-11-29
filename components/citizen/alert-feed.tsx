"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, MapPin, RefreshCw, WifiOff } from "lucide-react";
import { AlertCard } from "@/components/alerts/alert-card";
import { ALERT_FEED_ID } from "@/components/citizen/alert-bell";
import type { ActiveAlerts } from "@/lib/hooks/use-active-alerts";
import { getCurrentLocation } from "@/lib/utils/get-current-location";
import {
  ALERT_EMPTY_HINT,
  ALERT_EMPTY_TEXT,
  alertNotices,
  distanceText,
} from "@/lib/utils/alert-view";
import type { LatLng } from "@/lib/utils/geo";

/** Alerts shown before "Show all", so a long list never pushes the SOS card out of reach. */
const COLLAPSED_COUNT = 3;

/**
 * The citizen alert feed. Every active, unexpired public alert is listed regardless of where the
 * person is: location never hides an alert. Distance is shown only if the person presses the
 * button (the browser then asks for permission); it is held in memory and never stored or sent.
 */
export function AlertFeed({ alerts, online }: { alerts: ActiveAlerts; online: boolean }) {
  const [showAll, setShowAll] = useState(false);
  const [point, setPoint] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const loaded = alerts.status === "ready";
  const notices = alertNotices({
    loaded,
    online,
    fromCache: alerts.fromCache,
    truncated: alerts.truncated,
    skipped: alerts.skipped,
  });
  const shown = showAll ? alerts.alerts : alerts.alerts.slice(0, COLLAPSED_COUNT);
  const hiddenCount = alerts.alerts.length - shown.length;
  const hasCircle = alerts.alerts.some((a) => a.coordinates !== null);

  const showDistance = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const loc = await getCurrentLocation(); // explicit click only
      setPoint({ lat: loc.lat, lng: loc.lng });
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : "Unable to obtain your current location.");
    } finally {
      setLocating(false);
    }
  };

  return (
    <section
      id={ALERT_FEED_ID}
      tabIndex={-1}
      aria-labelledby="alert-feed-title"
      className="scroll-mt-24 space-y-3 focus:outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="alert-feed-title" className="text-lg font-semibold text-text-primary">
          Public alerts
        </h2>
        {loaded && alerts.count > 0 && hasCircle && (
          <button
            type="button"
            onClick={point ? () => setPoint(null) : showDistance}
            disabled={locating}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-black/10 bg-white px-3 text-[13px] text-text-primary hover:bg-subtle disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-blue"
          >
            {locating ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MapPin size={13} aria-hidden />}
            {point ? "Hide distance" : locating ? "Locating…" : "Show distance from my location"}
          </button>
        )}
      </div>

      {locationError && (
        <p role="alert" className="rounded-md bg-[#fff1f1] px-3.5 py-2.5 text-[13px] text-critical">
          {locationError}
        </p>
      )}

      {notices.map((n) => (
        <p
          key={n.text}
          role="status"
          className={`flex items-start gap-2 rounded-md px-3.5 py-2.5 text-[13px] leading-relaxed ${
            n.tone === "warning" ? "bg-[#fff7ec] text-[#8a4b00]" : "bg-subtle text-text-secondary"
          }`}
        >
          <WifiOff size={14} className="mt-0.5 shrink-0" aria-hidden /> <span>{n.text}</span>
        </p>
      ))}

      {alerts.status === "loading" && (
        <div role="status" className="flex items-center gap-2 rounded-[var(--radius-lg)] border border-black/8 bg-white p-4 text-sm text-text-secondary">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Loading alerts…
        </div>
      )}

      {alerts.status === "error" && alerts.error && (
        <div role="alert" className="rounded-[var(--radius-lg)] border border-critical/30 bg-[#fff1f1] p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-text-primary">
            <AlertTriangle size={16} className="text-critical" aria-hidden /> {alerts.error.title}
          </p>
          <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">{alerts.error.message}</p>
          <button
            type="button"
            onClick={alerts.retry}
            className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-black/10 bg-white px-3 text-[13px] hover:bg-subtle"
          >
            <RefreshCw size={13} aria-hidden /> Try again
          </button>
        </div>
      )}

      {loaded && alerts.expiredCount > 0 && (
        <p role="status" className="text-[12px] text-text-secondary">
          {alerts.expiredCount} alert{alerts.expiredCount === 1 ? " has" : "s have"} expired and {alerts.expiredCount === 1 ? "was" : "were"} removed from this list.
        </p>
      )}

      {loaded && alerts.count === 0 && (
        <div className="rounded-[var(--radius-lg)] border border-black/8 bg-white p-4">
          <p className="text-sm font-medium text-text-primary">{ALERT_EMPTY_TEXT}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-text-secondary">{ALERT_EMPTY_HINT}</p>
        </div>
      )}

      {loaded && alerts.count > 0 && (
        <div className="space-y-3">
          {shown.map((a) => (
            <AlertCard
              key={a.alertId}
              alert={a}
              now={alerts.now}
              variant="light"
              distance={point ? distanceText(a, point) : null}
            />
          ))}
          {(hiddenCount > 0 || showAll) && alerts.alerts.length > COLLAPSED_COUNT && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="min-h-9 rounded-md border border-black/10 bg-white px-3 text-[13px] text-text-primary hover:bg-subtle"
            >
              {showAll ? "Show fewer alerts" : `Show all ${alerts.alerts.length} alerts`}
            </button>
          )}
          {point && alerts.alerts.some((a) => a.coordinates === null) && (
            <p className="text-[12px] text-text-secondary">
              Alerts without a map area are shown for everyone and have no distance.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
