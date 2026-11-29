"use client";

import { useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { ActionAlert } from "@/components/responder/queue-state";
import {
  ALERT_DURATION,
  ALERT_DURATION_OPTIONS,
  ALERT_LIMITS,
  ALERT_RADIUS_KM,
  ALERT_SEVERITIES,
  ALERT_SEVERITY_LABELS,
} from "@/lib/constants/alert";
import { createAlert } from "@/lib/firebase/alerts";
import { useActionSubmit } from "@/lib/hooks/use-action-submit";
import { generateRequestId } from "@/lib/utils/alert-client";
import { getCurrentLocation } from "@/lib/utils/get-current-location";
import { buildCreateAlertRequest, type AlertFormInput } from "@/lib/validation/alert";

const LABEL = "mt-5 block text-[11px] font-medium uppercase tracking-wide text-text-inverse-muted/70";
const FIELD =
  "mt-2 w-full rounded-md border border-white/10 bg-ink p-3 text-sm text-white placeholder:text-text-inverse-muted/60 focus:outline-none focus:ring-1 focus:ring-brand-blue";

function FieldError({ message }: { message?: string }) {
  return message ? <p className="mt-1.5 text-[12px] text-[#ff8a8d]">{message}</p> : null;
}

/**
 * Publishes a public alert through the server (never a direct Firestore write). Mounted only
 * while open, so every opening starts with a fresh form and a fresh idempotency key; the key is
 * reused for retries within the same opening so a retry cannot publish a second alert.
 */
export function CreateAlertDialog({
  open,
  onClose,
  onPublished,
}: {
  open: boolean;
  onClose: () => void;
  /** Called ONLY after the server accepted the alert. */
  onPublished: (result: { duplicate: boolean }) => void;
}) {
  const { submitting, error, run, clearError } = useActionSubmit();
  const [requestId] = useState(() => generateRequestId());
  const [form, setForm] = useState<AlertFormInput>({
    severity: "warning",
    title: "",
    message: "",
    area: "",
    lat: "",
    lng: "",
    radiusKm: "",
    durationHours: ALERT_DURATION.defaultHours,
  });
  const [confirmed, setConfirmed] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const set = <K extends keyof AlertFormInput>(key: K, value: AlertFormInput[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const built = buildCreateAlertRequest(form, requestId);
  const errors = built.ok ? {} : built.fieldErrors;
  const shown = attempted ? errors : {};

  const close = () => {
    if (submitting) return;
    clearError();
    onClose();
  };

  // Only ever called from the button's click handler: the browser asks for permission then.
  const useMyLocation = async () => {
    setLocating(true);
    setLocationError(null);
    try {
      const loc = await getCurrentLocation();
      setForm((f) => ({
        ...f,
        lat: loc.lat.toFixed(5),
        lng: loc.lng.toFixed(5),
        radiusKm: f.radiusKm || "5",
      }));
    } catch (err) {
      setLocationError(err instanceof Error ? err.message : "Unable to obtain your current location.");
    } finally {
      setLocating(false);
    }
  };

  const handlePublish = async () => {
    setAttempted(true);
    if (!built.ok || !confirmed) return;
    const body = built.body;
    let duplicate = false;
    const ok = await run(async () => {
      const result = await createAlert(body);
      duplicate = result.duplicate;
    });
    if (ok) onPublished({ duplicate });
  };

  return (
    <Modal open={open} onClose={close} labelledBy="create-alert-title">
      <p className="text-xs font-medium text-brand-teal">Public alert</p>
      <h2 id="create-alert-title" className="mt-2 text-2xl font-semibold text-white">
        New alert
      </h2>
      <p className="mt-1 text-sm text-text-inverse-muted">
        Publishes to the public alert feed. It does not send push notifications or messages to devices.
      </p>

      <label htmlFor="alert-severity" className={LABEL}>
        Severity <span className="text-[#ff8a8d]">*</span>
      </label>
      <select
        id="alert-severity"
        value={form.severity}
        onChange={(e) => set("severity", e.target.value)}
        className={FIELD}
      >
        {ALERT_SEVERITIES.map((s) => (
          <option key={s} value={s}>
            {ALERT_SEVERITY_LABELS[s]}
          </option>
        ))}
      </select>
      <FieldError message={shown.severity} />

      <label htmlFor="alert-title" className={LABEL}>
        Title <span className="text-[#ff8a8d]">*</span>
      </label>
      <input
        id="alert-title"
        type="text"
        value={form.title}
        onChange={(e) => set("title", e.target.value)}
        maxLength={ALERT_LIMITS.title.max}
        placeholder="Short headline"
        className={FIELD}
      />
      <FieldError message={shown.title} />

      <label htmlFor="alert-message" className={LABEL}>
        Message <span className="text-[#ff8a8d]">*</span>
      </label>
      <textarea
        id="alert-message"
        value={form.message}
        onChange={(e) => set("message", e.target.value)}
        maxLength={ALERT_LIMITS.message.max}
        rows={4}
        placeholder="What people need to know and do. Plain text only."
        className={`${FIELD} resize-none`}
      />
      <p className="mt-1 text-right text-[11px] text-text-inverse-muted/70">
        {form.message.length}/{ALERT_LIMITS.message.max}
      </p>
      <FieldError message={shown.message} />

      <label htmlFor="alert-area" className={LABEL}>
        Area label (optional)
      </label>
      <input
        id="alert-area"
        type="text"
        value={form.area}
        onChange={(e) => set("area", e.target.value)}
        maxLength={ALERT_LIMITS.area.max}
        placeholder="For example: Riverside district"
        className={FIELD}
      />
      <FieldError message={shown.area} />

      <fieldset className="mt-5 rounded-md border border-white/10 p-4">
        <legend className="px-1 text-[11px] font-medium uppercase tracking-wide text-text-inverse-muted/70">
          Map area (optional)
        </legend>
        <p className="text-[12px] leading-relaxed text-text-inverse-muted">
          Give latitude, longitude and radius together, or leave all three empty. An alert without a map area is
          feed-only: it is listed for everyone and has no location.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="alert-lat" className="block text-[12px] text-text-inverse-muted">
              Latitude
            </label>
            <input
              id="alert-lat"
              type="text"
              inputMode="decimal"
              value={form.lat}
              onChange={(e) => set("lat", e.target.value)}
              placeholder="-90 to 90"
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="alert-lng" className="block text-[12px] text-text-inverse-muted">
              Longitude
            </label>
            <input
              id="alert-lng"
              type="text"
              inputMode="decimal"
              value={form.lng}
              onChange={(e) => set("lng", e.target.value)}
              placeholder="-180 to 180"
              className={FIELD}
            />
          </div>
        </div>
        <FieldError message={shown.coordinates} />
        <label htmlFor="alert-radius" className="mt-3 block text-[12px] text-text-inverse-muted">
          Radius (km, {ALERT_RADIUS_KM.min} to {ALERT_RADIUS_KM.max})
        </label>
        <input
          id="alert-radius"
          type="text"
          inputMode="decimal"
          value={form.radiusKm}
          onChange={(e) => set("radiusKm", e.target.value)}
          placeholder="For example 5"
          className={FIELD}
        />
        <FieldError message={shown.radiusKm} />
        <button
          type="button"
          onClick={useMyLocation}
          disabled={locating || submitting}
          className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-md border border-white/15 px-3 text-[13px] text-white hover:bg-white/5 disabled:opacity-60"
        >
          {locating ? <Loader2 size={13} className="animate-spin" aria-hidden /> : <MapPin size={13} aria-hidden />}
          {locating ? "Locating…" : "Use my location"}
        </button>
        {locationError && (
          <p role="alert" className="mt-2 text-[12px] text-[#ff8a8d]">
            {locationError}
          </p>
        )}
      </fieldset>

      <label htmlFor="alert-duration" className={LABEL}>
        Stays published for
      </label>
      <select
        id="alert-duration"
        value={form.durationHours}
        onChange={(e) => set("durationHours", Number(e.target.value))}
        className={FIELD}
      >
        {ALERT_DURATION_OPTIONS.map((o) => (
          <option key={o.hours} value={o.hours}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldError message={shown.durationHours} />

      <label className="mt-5 flex items-start gap-3 text-[13px] leading-relaxed text-text-inverse-muted">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
          className="mt-1 h-4 w-4 shrink-0"
        />
        <span>
          I understand that every signed-in user can read this public alert, that it cannot be edited after it is
          published (a responder can cancel it), and that it contains no private or sensitive personal information.
        </span>
      </label>
      {attempted && !confirmed && (
        <p className="mt-1.5 text-[12px] text-[#ff8a8d]">Please confirm before publishing.</p>
      )}

      <ActionAlert message={error} />

      <div className="mt-6 flex justify-end gap-3">
        <Button
          variant="secondary"
          className="bg-transparent text-white border-white/15 hover:bg-white/5"
          onClick={close}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button onClick={handlePublish} disabled={submitting || !confirmed}>
          {submitting && <Loader2 size={14} className="mr-1.5 animate-spin" />}
          {submitting ? "Publishing..." : "Publish alert"}
        </Button>
      </div>
    </Modal>
  );
}
