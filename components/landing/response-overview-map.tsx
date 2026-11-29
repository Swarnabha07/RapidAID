"use client";

import { useEffect, useRef } from "react";
import type { LatLngExpression } from "leaflet";

const INCIDENTS = [
  {
    id: "RPT-0248",
    title: "Medical assistance",
    location: "Park Street, Kolkata",
    coordinates: [22.5535, 88.3521] as LatLngExpression,
    severity: "High priority",
    color: "#ef6464",
    status: "Awaiting response",
  },
  {
    id: "RPT-0251",
    title: "Road obstruction",
    location: "Esplanade, Kolkata",
    coordinates: [22.5667, 88.35] as LatLngExpression,
    severity: "Active",
    color: "#38bdf8",
    status: "Team assigned",
  },
  {
    id: "RPT-0256",
    title: "Flooding reported",
    location: "Sealdah, Kolkata",
    coordinates: [22.5675, 88.3697] as LatLngExpression,
    severity: "High priority",
    color: "#ef6464",
    status: "Awaiting response",
  },
  {
    id: "RPT-0260",
    title: "Supply assistance",
    location: "Howrah Bridge, Kolkata",
    coordinates: [22.5851, 88.3468] as LatLngExpression,
    severity: "Resolved",
    color: "#22c58b",
    status: "Resolved",
  },
];

export function ResponseOverviewMap() {
  const mapContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let map: import("leaflet").Map | null = null;
    let cancelled = false;
    let animationFrame: number | undefined;

    async function initializeMap() {
      const L = await import("leaflet");

      if (cancelled || !mapContainerRef.current) return;

      map = L.map(mapContainerRef.current, {
        center: [22.5726, 88.3639],
        zoom: 12,
        zoomControl: false,
        scrollWheelZoom: false,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution:
          '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);

      L.control
        .zoom({
          position: "bottomright",
        })
        .addTo(map);

      INCIDENTS.forEach((incident) => {
        L.circleMarker(incident.coordinates, {
          radius: 8,
          color: "#ffffff",
          weight: 2,
          fillColor: incident.color,
          fillOpacity: 1,
        }).addTo(map!).bindPopup(`
            <div class="rapid-aid-map-popup">
              <span class="rapid-aid-map-popup-id">${incident.id}</span>
              <strong>${incident.title}</strong>
              <span>${incident.location}</span>
              <span class="rapid-aid-map-popup-status">${incident.status}</span>
            </div>
          `);
      });

      animationFrame = requestAnimationFrame(() => {
        map?.invalidateSize();
      });
    }

    initializeMap();

    return () => {
      cancelled = true;

      if (animationFrame !== undefined) {
        cancelAnimationFrame(animationFrame);
      }

      map?.remove();
    };
  }, []);

  return (
    <div
      ref={mapContainerRef}
      className="h-full w-full"
      role="application"
      aria-label="Interactive demonstration map showing sample emergency reports around Kolkata"
    />
  );
}
