"use client";
import { useEffect, useRef, useState } from "react";
import type { ExpressionSpecification, GeoJSONSource, Map as MLMap, StyleSpecification } from "maplibre-gl";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { BASE_STYLES } from "@/lib/mapStyles";
import { recolorStyle } from "@/lib/brandMap";
import { fmtInt } from "@/lib/format";
import { ErrorBox, Spinner } from "@/components/ui";

type Ciudad = {
  ine: string; name: string; province: string; center: [number, number] | null;
  parcelas: number; residenciales: number; con_indicios: number; tasa_indicios: number | null;
  niveles: Record<string, number>; ruina: number; deficiente: number;
  anio_medio: number | null; anio_min: number | null; expedientes: number; celdas_hechas: number; celdas: number;
};

type Medida = "con_indicios" | "viviendas";
const MEDIDAS: { id: Medida; label: string }[] = [
  { id: "con_indicios", label: "Viviendas con indicios" },
  { id: "viviendas", label: "Viviendas analizadas" },
];

// Rampa de color de la marca: de bege (poco) a vinho (mucho).
const RAMPA = ["#e9e4d3", "#d8c39a", "#c0602f", "#8f2f1c", "#4a261c"];

/** Mapa de calor 3D: cada columna es una celda de 150 m; su altura y color, cuántas viviendas tiene. */
export default function Analytics3D() {
  const { data, error } = useApi<{ umbral: number; ciudades: Ciudad[] }>("/analytics/cities");
  const [ine, setIne] = useState<string>("");
  const [medida, setMedida] = useState<Medida>("con_indicios");
  const [cargando, setCargando] = useState(false);
  const [maximo, setMaximo] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [listo, setListo] = useState(false);

  const ciudades = data?.ciudades ?? [];
  const actual = ciudades.find((c) => c.ine === ine) ?? ciudades[0];

  useEffect(() => {
    if (!ine && ciudades.length) setIne(ciudades[0].ine);
  }, [ciudades, ine]);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const maplibregl = (await import("maplibre-gl")).default;
      if (!vivo || !box.current) return;
      const map = new maplibregl.Map({
        container: box.current,
        style: { version: 8, sources: {}, layers: [] },
        center: [-6.5, 42.8],
        zoom: 6,
        pitch: 55,
        bearing: -20,
        maxPitch: 75,
        attributionControl: { compact: true },
        cooperativeGestures: true,
      });
      mapRef.current = map;
      map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
      const estilo = BASE_STYLES.find((s) => s.id === "minimalista") ?? BASE_STYLES[0];
      map.setStyle(estilo.style as string | StyleSpecification, {
        diff: false,
        transformStyle: (_p, next) => recolorStyle(next as StyleSpecification, "claro"),
      });
      map.on("style.load", () => {
        if (!vivo) return;
        map.addSource("rejilla", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        const etiqueta = map.getStyle().layers.find((l) => l.type === "symbol")?.id;
        map.addLayer({ id: "rejilla-3d", type: "fill-extrusion", source: "rejilla", paint: { "fill-extrusion-opacity": 0.88, "fill-extrusion-base": 0 } }, etiqueta);
        const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
        map.on("mousemove", "rejilla-3d", (e) => {
          const p = e.features?.[0]?.properties as { viviendas: number; con_indicios: number } | undefined;
          if (!p) return;
          map.getCanvas().style.cursor = "pointer";
          popup.setLngLat(e.lngLat).setHTML(`<div style="font:13px/1.35 system-ui"><b>${p.con_indicios}</b> con indicios<br/>${p.viviendas} viviendas analizadas</div>`).addTo(map);
        });
        map.on("mouseleave", "rejilla-3d", () => { map.getCanvas().style.cursor = ""; popup.remove(); });
        setListo(true);
      });
    })();
    return () => {
      vivo = false;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // Datos de la ciudad elegida.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !listo || !actual) return;
    let vivo = true;
    setCargando(true);
    api<GeoJSON.FeatureCollection>(`/analytics/grid.geojson?ine=${actual.ine}&size=150`)
      .then((fc) => {
        if (!vivo) return;
        (map.getSource("rejilla") as GeoJSONSource | undefined)?.setData(fc);
        const max = Math.max(1, ...fc.features.map((f) => Number((f.properties as Record<string, number>)[medida]) || 0));
        setMaximo(max);
        const valor: ExpressionSpecification = ["to-number", ["get", medida]];
        map.setPaintProperty("rejilla-3d", "fill-extrusion-height", ["*", valor, medida === "con_indicios" ? 900 / max : 600 / max]);
        map.setPaintProperty("rejilla-3d", "fill-extrusion-color", [
          "interpolate", ["linear"], valor,
          0, RAMPA[0], max * 0.15, RAMPA[1], max * 0.4, RAMPA[2], max * 0.7, RAMPA[3], max, RAMPA[4],
        ]);
        if (actual.center) map.flyTo({ center: actual.center, zoom: 13.4, pitch: 58, bearing: -25, duration: 1800, essential: true });
      })
      .catch(() => undefined)
      .finally(() => vivo && setCargando(false));
    return () => { vivo = false; };
  }, [actual, medida, listo]);

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
        <div>
          <h2 className="text-base font-semibold">Analítica territorial</h2>
          <p className="text-xs text-slate-500">Mapa de calor 3D en celdas de 150 m. Datos reales de la base de datos, umbral de indicios {data?.umbral ?? 35}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-xl bg-slate-100 p-0.5">
            {ciudades.map((c) => (
              <button key={c.ine} onClick={() => setIne(c.ine)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${actual?.ine === c.ine ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{c.name}</button>
            ))}
          </div>
          <div className="flex rounded-xl bg-slate-100 p-0.5">
            {MEDIDAS.map((m) => (
              <button key={m.id} onClick={() => setMedida(m.id)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${medida === m.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{m.label}</button>
            ))}
          </div>
        </div>
      </div>
      <ErrorBox error={error} />
      <div className="grid lg:grid-cols-[1fr_340px]">
        <div className="relative h-[460px] lg:h-[560px]">
          <div ref={box} className="h-full w-full" />
          {cargando && <div className="absolute left-3 top-3 flex items-center gap-2 rounded-lg bg-white/95 px-3 py-1.5 text-xs shadow"><Spinner className="h-3.5 w-3.5" /> Calculando…</div>}
          <div className="absolute bottom-3 left-3 rounded-xl bg-white/95 px-3 py-2 text-[11px] text-slate-600 shadow">
            <div className="mb-1 font-medium text-slate-800">{MEDIDAS.find((m) => m.id === medida)?.label} por celda</div>
            <div className="flex items-center gap-2">
              <span>0</span>
              <span className="flex h-2 w-32 overflow-hidden rounded-full">{RAMPA.map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span>
              <span className="tabular-nums">{fmtInt(maximo)}</span>
            </div>
          </div>
        </div>
        <div className="space-y-3 border-t border-slate-100 p-4 lg:border-l lg:border-t-0">
          {!data && !error && <div className="flex justify-center py-10"><Spinner className="h-5 w-5" /></div>}
          {ciudades.map((c) => (
            <button key={c.ine} onClick={() => setIne(c.ine)} className={`w-full rounded-2xl p-4 text-left transition ${actual?.ine === c.ine ? "bg-principal text-white" : "bg-slate-50 hover:bg-slate-100"}`}>
              <div className="flex items-baseline justify-between">
                <span className="text-lg font-semibold">{c.name}</span>
                <span className="text-xs opacity-70">{c.celdas ? `${(100 * c.celdas_hechas / c.celdas).toLocaleString("es-ES", { maximumFractionDigits: (100 * c.celdas_hechas) / c.celdas < 10 ? 1 : 0 })} % rastreado` : "sin rastrear"}</span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                <Dato v={fmtInt(c.residenciales)} k="viviendas analizadas" />
                <Dato v={fmtInt(c.con_indicios)} k="con indicios de desuso" />
                <Dato v={c.tasa_indicios !== null ? `${c.tasa_indicios} %` : "—"} k="de las analizadas" />
                <Dato v={fmtInt(c.expedientes)} k="expedientes" />
                <Dato v={`${fmtInt(c.niveles.indicios_altos ?? 0)} · ${fmtInt(c.niveles.indicios_medios ?? 0)}`} k="indicios altos · medios" />
                <Dato v={`${fmtInt(c.ruina)} · ${fmtInt(c.deficiente)}`} k="en ruina · deficientes" />
                <Dato v={c.anio_medio ? String(c.anio_medio) : "—"} k="año medio de construcción" />
                <Dato v={c.anio_min ? String(c.anio_min) : "—"} k="la más antigua" />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

function Dato({ v, k }: { v: string; k: string }) {
  return (
    <div>
      <div className="text-base font-semibold tabular-nums">{v}</div>
      <div className="text-[11px] leading-tight opacity-70">{k}</div>
    </div>
  );
}
