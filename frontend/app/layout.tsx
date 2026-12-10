import type { Metadata, Viewport } from "next";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Heredai",
  description: "Detección e investigación de viviendas en desuso en España: Catastro, titularidad legítima y CRM",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#353524" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
