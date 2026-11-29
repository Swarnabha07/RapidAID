import type { Timestamp } from "firebase/firestore";
import type { AlertSeverity } from "@/lib/constants/alert";

export { ALERT_SEVERITIES } from "@/lib/constants/alert";
export type { AlertSeverity };

/** A latitude/longitude pair. */
export interface AlertCoordinates {
  lat: number;
  lng: number;
}

/**
 * What POST /api/alerts accepts. These are the ONLY approved fields; anything else in a request
 * body is ignored by the server. `area` is a plain text label (never an object).
 */
export interface CreateAlertRequest {
  severity: AlertSeverity;
  title: string;
  message: string;
  area?: string;
  coordinates?: AlertCoordinates;
  radiusKm?: number;
  /** Hours; 0.25 to 168. Default 24. */
  durationHours?: number;
  /** Idempotency key, 8-64 characters of [A-Za-z0-9_-]. */
  requestId?: string;
}

/** What PATCH /api/alerts/[id] accepts. Cancellation is the only supported change. */
export interface CancelAlertRequest {
  action: "cancel";
  reason?: string;
}

/**
 * Document in `alerts/{alertId}` as the server writes it. PUBLIC: every signed-in user can read
 * it, so it never holds the creator's UID or name (those live in the server-only `alertAudit`).
 */
export interface Alert {
  alertId: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  /** Plain label; "" when none was given. */
  area: string;
  coordinates: AlertCoordinates | null;
  radiusKm: number | null;
  /** Coarse grid cells covering the circle; [] for a region-label-only (feed-only) alert. */
  geoCells: string[];
  active: boolean;
  /** Role label only, e.g. "Medical responder". */
  issuedBy: string;
  createdAt: Timestamp | string | number;
  expiresAt: Timestamp | string | number;
}

/**
 * What a read of `alerts/{id}` may really contain: documents written before T7 can hold extra
 * fields (createdBy, createdByName, an object-shaped `area`) and miss others. Every field is
 * untrusted until the projection normalises it.
 */
export interface LegacyAlertRead {
  alertId?: unknown;
  title?: unknown;
  message?: unknown;
  severity?: unknown;
  area?: unknown;
  coordinates?: unknown;
  radiusKm?: unknown;
  geoCells?: unknown;
  active?: unknown;
  issuedBy?: unknown;
  createdAt?: unknown;
  expiresAt?: unknown;
  /** Legacy, private: never copied to any output. */
  createdBy?: unknown;
  createdByName?: unknown;
  [key: string]: unknown;
}

/** The public projection returned by GET /api/alerts: an explicit allowlist, ISO timestamps. */
export interface PublicAlert {
  alertId: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  area: string;
  coordinates: AlertCoordinates | null;
  radiusKm: number | null;
  issuedBy: string;
  createdAt: string | null;
  expiresAt: string;
}

/** Client display shape: the same public fields with epoch-millisecond timestamps. */
export interface AlertView {
  alertId: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  area: string;
  coordinates: AlertCoordinates | null;
  radiusKm: number | null;
  issuedBy: string;
  createdAt: number | null;
  expiresAt: number;
}

export type ResourceDashboard = "medical" | "rescue";

export interface ResourceItem {
  resourceId: string;
  dashboard: ResourceDashboard;
  type: string;
  quantityAvailable: number;
  location: string | { lat: number; lng: number; address?: string };
  updatedAt: Timestamp | string | number;
  unitLabel?: string;
  notes?: string | null;
}
