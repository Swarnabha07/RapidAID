import { Activity, MapPin, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmergencyHelpButton } from "@/components/landing/emergency-help-button";
import { ResponseOverviewMap } from "@/components/landing/response-overview-map";

export function HeroSection() {
  return (
    <section className="bg-ink pb-20 pt-14 sm:pb-28 sm:pt-20">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 sm:px-8 lg:grid-cols-2 lg:items-center lg:gap-10">
        <div>
          <p className="text-xs font-medium tracking-wide text-brand-teal">
            Resilient by design. Ready for response.
          </p>
          <h1 className="mt-4 text-4xl font-semibold leading-[1.08] text-white sm:text-5xl lg:text-[3.1rem]">
            Help should never stop because networks do.
          </h1>
          <p className="mt-5 max-w-md text-[15px] leading-relaxed text-text-inverse-muted">
            RapidAID connects people affected by disasters with emergency
            response teams through intelligent triage, offline-first reporting,
            and coordinated emergency response.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <EmergencyHelpButton size="lg" />
            <Button size="lg" variant="outlineInverse">
              Explore the Platform ↗
            </Button>
          </div>

          <p className="mt-8 text-xs text-text-inverse-muted/80">
            Built for emergencies. Designed for unreliable connectivity.
          </p>
        </div>

        <ResponseOverviewPreview />
      </div>
    </section>
  );
}

function ResponseOverviewPreview() {
  return (
    <div className="overflow-hidden rounded-[var(--radius-lg)] border border-white/10 bg-ink-raised shadow-2xl shadow-black/40">
      {/* Workspace header */}
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-5">
        <div>
          <p className="text-[13px] font-semibold text-white">
            RapidAID <span className="text-white/30">/</span> Response overview
          </p>
          <p className="mt-0.5 text-[10px] text-text-inverse-muted">
            Incident coordination workspace
          </p>
        </div>

        <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-brand-teal/20 bg-brand-teal/10 px-2.5 py-1 text-[10px] font-medium text-brand-teal">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-teal" />
          Demo workspace
        </span>
      </div>

      {/* Map heading */}
      <div className="flex items-center justify-between gap-3 px-4 pb-3 pt-4 sm:px-5">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
            Response activity
          </p>
          <p className="mt-1 flex items-center gap-1 text-[11px] text-text-inverse-muted">
            <MapPin size={11} />
            Kolkata, West Bengal
          </p>
        </div>

        <span className="flex items-center gap-1.5 text-[10px] text-text-inverse-muted">
          <Radio size={12} className="text-brand-teal" />
          Sample locations
        </span>
      </div>

      {/* Actual Leaflet map */}
      <div className="relative mx-4 h-64 overflow-hidden rounded-lg border border-white/10 sm:mx-5 sm:h-[290px]">
        <ResponseOverviewMap />

        <div className="pointer-events-none absolute left-3 top-3 z-[400] rounded-md border border-white/60 bg-white/90 px-2.5 py-2 shadow-lg backdrop-blur">
          <p className="text-[9px] font-bold uppercase tracking-wider text-gray-500">
            Demonstration area
          </p>
          <p className="mt-0.5 text-xs font-semibold text-gray-900">
            Greater Kolkata
          </p>
        </div>
      </div>

      {/* Map legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 pt-4 text-[10px] text-text-inverse-muted sm:px-5">
        <LegendDot className="bg-[#ef6464]" label="High priority" />
        <LegendDot className="bg-sky-400" label="Active" />
        <LegendDot className="bg-[#22c58b]" label="Resolved" />
      </div>

      {/* Statistics */}
      <div className="mx-4 mt-4 grid grid-cols-3 gap-2 border-t border-white/10 px-1 pt-4 sm:mx-5">
        <Stat value="24" label="Active incidents" />
        <Stat value="04" label="High priority" tone="text-[#ff8a8d]" />
        <Stat value="08" label="Teams responding" />
      </div>

      {/* Workspace status */}
      <div className="mx-4 mb-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/5 bg-white/[0.03] px-3 py-2.5 text-[10px] text-text-inverse-muted sm:mx-5">
        <span className="flex items-center gap-1.5">
          <Activity size={12} className="text-brand-teal" />
          Illustrative response environment
        </span>
        <span>Fictional incident data</span>
      </div>

      <p className="px-4 pb-4 text-center text-[9px] leading-relaxed text-text-inverse-muted/50 sm:px-5">
        Interactive OpenStreetMap · Markers and statistics are for demonstration
        purposes only.
      </p>
    </div>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`h-2 w-2 rounded-full ${className}`} />
      {label}
    </span>
  );
}

function Stat({
  value,
  label,
  tone = "text-white",
}: {
  value: string;
  label: string;
  tone?: string;
}) {
  return (
    <div>
      <p className={`text-lg font-semibold ${tone}`}>{value}</p>
      <p className="text-[11px] text-text-inverse-muted">{label}</p>
    </div>
  );
}
