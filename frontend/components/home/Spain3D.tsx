"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MLMap, StyleSpecification } from "maplibre-gl";
import { BASE_STYLES, TERRAIN_DEM } from "@/lib/mapStyles";
import { recolorStyle } from "@/lib/brandMap";

export type Ciudad = { ine: string; name: string; center: [number, number] | null; residenciales: number; con_indicios: number };

/**
 * España en 3D (relieve real del terreno, inclinada y girando despacio) con una marca en cada
 * ciudad donde Heredai ya trabaja. Las cifras de cada marca vienen de la base de datos.
 */
export default function Spain3D({ ciudades }: { ciudades: Ciudad[] }) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [listo, setListo] = useState(false);

  useEffect(() => {
    let vivo = true;
    let giro = 0;
    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (!vivo || !box.current) return;
      const movil = box.current.clientWidth < 640;
      const map = new maplibregl.Map({
        container: box.current,
        style: { version: 8, sources: {}, layers: [] },
        center: movil ? [-4.6, 40.2] : [-4.6, 40.6],
        zoom: movil ? 4.55 : 5.15,
        pitch: 58,
        bearing: -12,
        maxPitch: 70,
        interactive: false,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      const estilo = BASE_STYLES.find((s) => s.id === "minimalista") ?? BASE_STYLES[0];
      map.setStyle(estilo.style as string | StyleSpecification, {
        diff: false,
        transformStyle: (_prev, next) => recolorStyle(next as StyleSpecification, "claro"),
      });
      map.on("style.load", () => {
        if (!vivo) return;
        map.addSource("relieve", { type: "raster-dem", tiles: [TERRAIN_DEM], encoding: "terrarium", tileSize: 256, maxzoom: 12 });
        map.addSource("sombras", { type: "raster-dem", tiles: [TERRAIN_DEM], encoding: "terrarium", tileSize: 256, maxzoom: 12 });
        const primeraEtiqueta = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
        map.addLayer(
          { id: "sombreado", type: "hillshade", source: "sombras", paint: { "hillshade-shadow-color": "#4a261c", "hillshade-highlight-color": "#f6f3ea", "hillshade-accent-color": "#8a6a55", "hillshade-exaggeration": 0.55 } },
          primeraEtiqueta,
        );
        map.setTerrain({ source: "relieve", exaggeration: 9 });
        setListo(true);
      });
      const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reducir) {
        // Giro lento y continuo: grado y medio por segundo.
        let t0 = performance.now();
        const paso = (t: number) => {
          const dt = t - t0;
          t0 = t;
          map.setBearing(map.getBearing() + dt * 0.0015);
          giro = requestAnimationFrame(paso);
        };
        map.once("idle", () => { if (vivo) giro = requestAnimationFrame(paso); });
      }
    })();
    return () => {
      vivo = false;
      cancelAnimationFrame(giro);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Marcas de las ciudades (se recolocan solas al girar el mapa).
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
          el.innerHTML = `<span class="marca-pulso"></span><span class="marca-punto"></span><span class="marca-texto"><b>${c.name}</b><span>${c.con_indicios.toLocaleString("es-ES")} viviendas con indicios</span></span>`;
          return new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(c.center as [number, number]).addTo(map);
        });
    })();
    return () => {
      vivo = false;
      marcas.forEach((m) => m.remove());
    };
  }, [ciudades, listo]);

  return <div ref={box} className="h-full w-full" aria-label="Mapa de España en relieve con las ciudades donde trabaja Heredai" role="img" />;
}
