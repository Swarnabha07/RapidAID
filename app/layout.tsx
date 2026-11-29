import type { Metadata, Viewport } from "next";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { AuthProvider } from "@/lib/firebase/auth";
import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";

export const metadata: Metadata = {
  title: "RapidAID — Resilient by design, ready for response",
  description:
    "RapidAID connects people affected by disasters with emergency response teams through intelligent triage, offline-first reporting, and coordinated emergency response.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  themeColor: "#2d5bf0",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-canvas text-text-primary">
        <AuthProvider>{children}</AuthProvider>
        <ServiceWorkerRegister enabled={process.env.NODE_ENV === "production"} />
      </body>
    </html>
  );
}
