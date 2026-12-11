"use client";
import { useState } from "react";
import clsx from "clsx";

// PNOA histórico del IGN (WMS, CC BY 4.0 scne.es). Una capa por año de vuelo; el navegador pide
// solo la vivienda abierta y solo cuando se muestra (no hay descargas masivas).
const WMS = "https://www.ign.es/wms/pnoa-historico";
const YEARS = Array.from({ length: 2024 - 2004 + 1 }, (_, i) => 2024 - i);

function url(year: number, lon: number, lat: number, w: number, h: number, halfM = 45) {
  const dLat = halfM / 111_320;
  const dLon = (halfM * (w / h)) / (111_320 * Math.cos((lat * Math.PI) / 180));
  // WMS 1.3.0 con EPSG:4326: el BBOX va en orden latitud, longitud.
  const bbox = [lat - dLat, lon - dLon, lat + dLat, lon + dLon].map((v) => v.toFixed(6)).join(",");
  const p = new URLSearchParams({ SERVICE: "WMS", VERSION: "1.3.0", REQUEST: "GetMap", LAYERS: `PNOA${year}`, STYLES: "", CRS: "EPSG:4326", BBOX: bbox, WIDTH: String(w), HEIGHT: String(h), FORMAT: "image/jpeg" });
  return `${WMS}?${p}`;
}

export default function HistoricOrtho({ lon, lat, compact }: { lon: number; lat: number; compact?: boolean }) {
  const [sel, setSel] = useState<number>(YEARS[0]);
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const big = compact ? { w: 320, h: 200 } : { w: 480, h: 300 };
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
        <img key={sel} src={url(sel, lon, lat, big.w, big.h)} alt={`Ortofoto ${sel} de la parcela`} width={big.w} height={big.h} className="block h-auto w-full" />
        <span className="pointer-events-none absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.35)]" aria-hidden />
        <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">{sel}</span>
      </div>
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="listbox" aria-label="Año del vuelo">
        {YEARS.map((y) => (
          <button key={y} role="option" aria-selected={sel === y} onClick={() => setSel(y)}
            className={clsx("relative shrink-0 overflow-hidden rounded-lg border text-[11px]", sel === y ? "border-principal ring-2 ring-principal" : "border-slate-200 hover:border-slate-400", failed.has(y) && "opacity-40")}>
            <img src={url(y, lon, lat, 96, 64)} alt="" width={96} height={64} loading="lazy" className="block h-12 w-[72px] object-cover"
              onError={() => setFailed((s) => new Set(s).add(y))} />
            <span className="absolute inset-x-0 bottom-0 bg-black/50 text-center text-white">{y}</span>
          </button>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        Ortofotos históricas PNOA · © Instituto Geográfico Nacional (CC BY 4.0). Compara años para ver si el tejado se deteriora o la vegetación invade el patio.
        Algunos años no tienen vuelo en esta zona y salen en blanco.
      </p>
    </div>
  );
}
