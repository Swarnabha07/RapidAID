import { AlertTriangle, Info, Siren } from "lucide-react";
import type { AlertView } from "@/lib/types/alert";
import type { AlertSeverity } from "@/lib/constants/alert";
import { expiryText, severityLabel } from "@/lib/utils/alert-view";

export type AlertCardVariant = "light" | "dark";

const ICON: Record<AlertSeverity, typeof Info> = {
  info: Info,
  warning: AlertTriangle,
  critical: Siren,
};

// Colour is never the only signal: every card also shows the severity as text and an icon.
const STYLES: Record<AlertCardVariant, Record<AlertSeverity, { box: string; badge: string }>> = {
  light: {
    critical: { box: "border-critical/40 bg-[#fff1f1]", badge: "bg-critical text-white" },
    warning: { box: "border-high/40 bg-[#fff7ec]", badge: "bg-high text-white" },
    info: { box: "border-black/10 bg-white", badge: "bg-brand-blue text-white" },
  },
  dark: {
    critical: { box: "border-critical/40 bg-critical-soft", badge: "bg-critical text-white" },
    warning: { box: "border-high/40 bg-high-soft", badge: "bg-high text-white" },
    info: { box: "border-white/10 bg-ink-raised", badge: "bg-brand-blue text-white" },
  },
};

function formatTime(ms: number | null): string | null {
  return ms === null ? null : new Date(ms).toLocaleString();
}

/**
 * One public alert. All text is rendered through React (escaped); nothing is injected as HTML.
 * Critical alerts use role="alert" so assistive technology announces them.
 */
export function AlertCard({
  alert,
  now,
  variant = "light",
  distance,
  actions,
}: {
  alert: AlertView;
  now: number;
  variant?: AlertCardVariant;
  /** Pre-computed distance wording; only passed when the person chose to show distance. */
  distance?: string | null;
  /** Optional controls (for example the responder's cancel button). */
  actions?: React.ReactNode;
}) {
  const Icon = ICON[alert.severity];
  const style = STYLES[variant][alert.severity];
  const dark = variant === "dark";
  const main = dark ? "text-white" : "text-text-primary";
  const muted = dark ? "text-text-inverse-muted" : "text-text-secondary";
  const created = formatTime(alert.createdAt);

  return (
    <article
      role={alert.severity === "critical" ? "alert" : undefined}
      aria-label={`${severityLabel(alert.severity)} alert: ${alert.title}`}
      className={`rounded-[var(--radius-lg)] border p-4 ${style.box}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${style.badge}`}
        >
          <Icon size={12} aria-hidden /> {severityLabel(alert.severity)}
        </span>
        <span className={`text-[12px] ${muted}`}>{expiryText(alert.expiresAt, now)}</span>
      </div>

      <h3 className={`mt-2 text-[15px] font-semibold ${main}`}>{alert.title}</h3>
      <p className={`mt-1 whitespace-pre-line text-[13.5px] leading-relaxed ${main}`}>{alert.message}</p>

      <dl className={`mt-3 space-y-0.5 text-[12px] ${muted}`}>
        {alert.area && (
          <div className="flex gap-1.5">
            <dt className="font-medium">Area:</dt>
            <dd>{alert.area}</dd>
          </div>
        )}
        {alert.coordinates && alert.radiusKm !== null && (
          <div className="flex gap-1.5">
            <dt className="font-medium">Radius:</dt>
            <dd>{alert.radiusKm} km around the alert centre</dd>
          </div>
        )}
        <div className="flex gap-1.5">
          <dt className="font-medium">Issued by:</dt>
          <dd>{alert.issuedBy}</dd>
        </div>
        {created && (
          <div className="flex gap-1.5">
            <dt className="font-medium">Published:</dt>
            <dd>{created}</dd>
          </div>
        )}
        <div className="flex gap-1.5">
          <dt className="font-medium">Expires:</dt>
          <dd>{new Date(alert.expiresAt).toLocaleString()}</dd>
        </div>
      </dl>

      {distance && <p className={`mt-2 text-[12px] font-medium ${main}`}>{distance}</p>}
      {actions && <div className="mt-3">{actions}</div>}
    </article>
  );
}
