import type { MetadataRoute } from "next";

// Permite instalar Heredai en el móvil («Añadir a pantalla de inicio») con su isotipo.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/inicio",
    name: "Heredai",
    short_name: "Heredai",
    description: "Heredai · uso interno del despacho",
    start_url: "/inicio",
    display: "standalone",
    background_color: "#4a261c",
    theme_color: "#4a261c",
    lang: "es",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
