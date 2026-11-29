"use client";

import { useState } from "react";
import { AlertTriangle, Bell, Loader2, Plus, RefreshCw, WifiOff } from "lucide-react";
import { AlertCard } from "@/components/alerts/alert-card";
import { CreateAlertDialog } from "@/components/responder/create-alert-dialog";
import { Button } from "@/components/ui/button";
import { ActionAlert } from "@/components/responder/queue-state";
import { cancelAlert } from "@/lib/firebase/alerts";
import type { ActiveAlerts } from "@/lib/hooks/use-active-alerts";
import { useActionSubmit } from "@/lib/hooks/use-action-submit";
import { ALERT_LIMITS } from "@/lib/constants/alert";
import { ALERT_EMPTY_TEXT, alertNotices, bellLabel } from "@/lib/utils/alert-view";
import { buildCancelAlertRequest } from "@/lib/validation/alert";
import type { AlertView } from "@/lib/types/alert";

/** DOM id of the panel on the responder dashboards. */
export const RESPONDER_ALERTS_ID = "responder-alerts";

const COLLAPSED_COUNT = 3;

export interface ResponderAlertSummary {
  loaded: boolean;
  count: number;
  critical: number;
}

/** Header bell for responders: the real active-alert count, and a jump to the alert panel. */
export function ResponderAlertBell({ summary }: { summary: ResponderAlertSummary }) {
  const showBadge = summary.loaded && summary.count > 0;
  const label = bellLabel(summary);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={() => {
        const panel = document.getElementById(RESPONDER_ALERTS_ID);
        if (!panel) return;
        panel.scrollIntoView({ behavior: "smooth", block: "start" });
        panel.focus({ preventScroll: true });
      }}
      className="relative flex h-9 w-9 items-center justify-center rounded-md text-text-inverse-muted hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
    >
      <Bell size={17} aria-hidden />
      {showBadge && (
        <span
          aria-hidden
          className={`absolute -right-0.5 -top-0.5 flex h-[16px] min-w-[16px] items-center justify-center rounded-full px-1 text-[10px] font-semibold text-white ${
            summary.critical > 0 ? "bg-critical" : "bg-brand-blue"
          }`}
        >
          {summary.count > 9 ? "9+" : summary.count}
        </span>
      )}
    </button>
  );
}

function CancelControl({ alert, onDone }: { alert: AlertView; onDone: (message: string) => void }) {
  const { submitting, error, run, clearError } = useActionSubmit();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");

  if (!confirming) {
    return (
      <Button
        variant="secondary"
        size="sm"
        className="bg-transparent text-white border-white/20 hover:bg-white/10"
        onClick={() => setConfirming(true)}
      >
        Cancel alert
      </Button>
    );
  }

  const confirm = async () => {
    let already = false;
    const ok = await run(async () => {
      const result = await cancelAlert(alert.alertId, buildCancelAlertRequest(reason));
      already = result.alreadyCancelled;
    });
    if (ok) onDone(already ? "That alert was already cancelled." : "Alert cancelled. It is removed from the feed.");
  };

  return (
    <div className="space-y-2">
      <p className="text-[13px] text-text-inverse-muted">
        Cancel this alert for everyone? Readers lose it from the feed; this cannot be undone.
      </p>
      <label htmlFor={`cancel-reason-${alert.alertId}`} className="block text-[11px] uppercase tracking-wide text-text-inverse-muted/70">
        Reason (optional, kept privately)
      </label>
      <input
        id={`cancel-reason-${alert.alertId}`}
        type="text"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={ALERT_LIMITS.cancelReason.max}
        className="w-full rounded-md border border-white/10 bg-ink p-2.5 text-sm text-white focus:outline-none focus:ring-1 focus:ring-brand-blue"
      />
      <ActionAlert message={error} />
      <div className="flex gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="bg-transparent text-white border-white/15 hover:bg-white/5"
          onClick={() => {
            clearError();
            setConfirming(false);
          }}
          disabled={submitting}
        >
          Keep alert
        </Button>
        <Button variant="danger" size="sm" onClick={confirm} disabled={submitting}>
          {submitting && <Loader2 size={13} className="mr-1 animate-spin" aria-hidden />}
          {submitting ? "Cancelling..." : "Cancel alert"}
        </Button>
      </div>
    </div>
  );
}

/**
 * Responder view of the public alerts: the active list, a "New alert" action and a cancel action
 * per alert. Every responder (medical, rescue, admin) can publish at any severity and cancel any
 * alert; the server re-checks the role. The panel only ever says "published to the alert feed"
 * after the server accepted the request: nothing is pushed or delivered to devices.
 */
export function AlertPanel({ alerts, online }: { alerts: ActiveAlerts; online: boolean }) {
  const [creating, setCreating] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loaded = alerts.status === "ready";
  const notices = alertNotices({
    loaded,
    online,
    fromCache: alerts.fromCache,
    truncated: alerts.truncated,
    skipped: alerts.skipped,
  });
  const shown = showAll ? alerts.alerts : alerts.alerts.slice(0, COLLAPSED_COUNT);

  return (
    <section
      id={RESPONDER_ALERTS_ID}
      tabIndex={-1}
      aria-labelledby="responder-alerts-title"
      className="scroll-mt-20 space-y-3 rounded-[var(--radius-lg)] border border-white/8 bg-ink-raised p-4 focus:outline-none sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="responder-alerts-title" className="text-base font-semibold text-white">
            Public alerts
          </h2>
          <p className="text-[12px] text-text-inverse-muted">
            Published to the alert feed that signed-in users can read. Not pushed to devices.
          </p>
        </div>
        <Button size="sm" onClick={() => { setMessage(null); setCreating(true); }}>
          <Plus size={14} aria-hidden /> New alert
        </Button>
      </div>

      {message && (
        <p role="status" className="rounded-md bg-normal-soft px-3.5 py-2.5 text-[13px] text-[#7ee2a8]">
          {message}
        </p>
      )}

      {notices.map((n) => (
        <p key={n.text} role="status" className="flex items-start gap-2 rounded-md bg-high-soft px-3.5 py-2.5 text-[13px] leading-relaxed text-[#ffb36b]">
          <WifiOff size={14} className="mt-0.5 shrink-0" aria-hidden /> <span>{n.text}</span>
        </p>
      ))}

      {alerts.status === "loading" && (
        <p role="status" className="flex items-center gap-2 text-sm text-text-inverse-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden /> Loading alerts…
        </p>
      )}

      {alerts.status === "error" && alerts.error && (
        <div role="alert" className="rounded-md border border-critical/30 p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-white">
            <AlertTriangle size={16} className="text-[#ff8a8d]" aria-hidden /> {alerts.error.title}
          </p>
          <p className="mt-1 text-[13px] text-text-inverse-muted">{alerts.error.message}</p>
          <button
            type="button"
            onClick={alerts.retry}
            className="mt-3 inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3.5 py-2 text-[13px] text-white hover:bg-white/5"
          >
            <RefreshCw size={13} aria-hidden /> Try again
          </button>
        </div>
      )}

      {loaded && alerts.count === 0 && (
        <p className="text-sm text-text-inverse-muted">{ALERT_EMPTY_TEXT}</p>
      )}

      {loaded && alerts.count > 0 && (
        <div className="space-y-3">
          {shown.map((a) => (
            <AlertCard
              key={a.alertId}
              alert={a}
              now={alerts.now}
              variant="dark"
              actions={<CancelControl alert={a} onDone={setMessage} />}
            />
          ))}
          {alerts.alerts.length > COLLAPSED_COUNT && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="rounded-md border border-white/15 px-3.5 py-2 text-[13px] text-white hover:bg-white/5"
            >
              {showAll ? "Show fewer alerts" : `Show all ${alerts.alerts.length} alerts`}
            </button>
          )}
        </div>
      )}

      {creating && (
        <CreateAlertDialog
          open
          onClose={() => setCreating(false)}
          onPublished={({ duplicate }) => {
            setCreating(false);
            setMessage(
              duplicate
                ? "This alert was already published to the alert feed."
                : "Published to the alert feed.",
            );
          }}
        />
      )}
    </section>
  );
}
