/** Shared fixtures for the T7 tests. */
import type { LegacyAlertRead, AlertView } from "@/lib/types/alert";

export const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);
export const HOUR = 3_600_000;

export const ACTOR = { uid: "uid-responder-1", name: "Dr. Example", role: "medical" } as const;

/** A valid request body. Override fields per test. */
export function body(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    severity: "warning",
    title: "Flood warning",
    message: "River levels are rising. Move to higher ground.",
    area: "Riverside district",
    coordinates: { lat: 22.9, lng: 88.4 },
    radiusKm: 5,
    durationHours: 6,
    requestId: "req-12345678",
    ...over,
  };
}

/** A stored public alert document, as the server writes it (Timestamps replaced by Dates). */
export function storedDoc(over: Record<string, unknown> = {}): LegacyAlertRead {
  return {
    alertId: "al_1",
    title: "Flood warning",
    message: "River levels are rising.",
    severity: "warning",
    area: "Riverside district",
    coordinates: { lat: 22.9, lng: 88.4 },
    radiusKm: 5,
    geoCells: ["g1_1"],
    active: true,
    issuedBy: "Medical responder",
    createdAt: new Date(NOW - HOUR),
    expiresAt: new Date(NOW + HOUR),
    ...over,
  };
}

export function view(over: Partial<AlertView> = {}): AlertView {
  return {
    alertId: "a1",
    title: "T",
    message: "M",
    severity: "info",
    area: "",
    coordinates: null,
    radiusKm: null,
    issuedBy: "Responder",
    createdAt: NOW - HOUR,
    expiresAt: NOW + HOUR,
    ...over,
  };
}
