"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, StyleSpecification } from "maplibre-gl";

export type Ciudad = { ine: string; name: string; center: [number, number] | null; residenciales: number; con_indicios: number };

// Península y Baleares, con el norte arriba: Asturias arriba, Cádiz abajo.
const PENINSULA: [[number, number], [number, number]] = [[-9.6, 35.75], [4.5, 43.95]];

// Estilo propio y mínimo: tierra, mar y fronteras en los colores de la marca. Sin carreteras ni
// nombres, así pesa muy poco (solo las teselas de zoom bajo de OpenFreeMap).
const ESTILO: StyleSpecification = {
  version: 8,
  sources: { osm: { type: "vector", url: "https://tiles.openfreemap.org/planet", attribution: "© OpenStreetMap · OpenFreeMap" } },
  layers: [
    { id: "tierra", type: "background", paint: { "background-color": "#dcd8ca" } },
    { id: "mar", type: "fill", source: "osm", "source-layer": "water", paint: { "fill-color": "#edebe4" } },
    {
      id: "provincias", type: "line", source: "osm", "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#edebe4", "line-width": 0.8 },
    },
    {
      id: "paises", type: "line", source: "osm", "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": "#bab5a0", "line-width": 1.4 },
    },
  ],
};

/** Mapa de España plano y minimalista con una marca en cada ciudad donde Heredai ya trabaja. */
export default function Spain3D({ ciudades }: { ciudades: Ciudad[] }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    let vivo = true;
    let obs: ResizeObserver | null = null;
    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (!vivo || !box.current) return;
      const movil = box.current.clientWidth < 640;
      const map = new maplibregl.Map({
        container: box.current,
        style: ESTILO,
        bounds: PENINSULA,
        fitBoundsOptions: { padding: movil ? { top: 70, bottom: 110, left: 12, right: 12 } : { top: 60, bottom: 90, left: 40, right: 40 } },
        interactive: false,
        attributionControl: { compact: true },
        fadeDuration: 0,
      });
      mapRef.current = map;
      map.on("load", () => vivo && setListo(true));
      obs = new ResizeObserver(() => {
        map.resize();
        map.fitBounds(PENINSULA, { padding: (box.current?.clientWidth ?? 800) < 640 ? { top: 70, bottom: 110, left: 12, right: 12 } : { top: 60, bottom: 90, left: 40, right: 40 }, animate: false });
      });
      obs.observe(box.current);
    })();
    return () => {
      vivo = false;
      obs?.disconnect();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !listo) return;
    let marcas: { remove: () => void }[] = [];
    let vivo = true;
    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (!vivo) return;
      marcas = ciudades
        .filter((c) => c.center)
        .map((c) => {
          const el = document.createElement("div");
          el.className = "marca-ciudad";
          el.innerHTML = `<span class="marca-pulso"></span><span class="marca-punto"></span><span class="marca-texto"><b>${c.name}</b><span>${c.con_indicios.toLocaleString("es-ES")} con indicios</span></span>`;
          return new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(c.center as [number, number]).addTo(map);
        });
    })();
    return () => {
      vivo = false;
      marcas.forEach((m) => m.remove());
    };
  }, [ciudades, listo]);

  return <div ref={box} className="h-full w-full" aria-label="Mapa de España con las ciudades donde trabaja Heredai" role="img" />;
}
