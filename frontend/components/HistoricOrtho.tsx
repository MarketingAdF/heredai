"use client";
import { useEffect, useRef, useState } from "react";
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

// Los años sin vuelo en la zona devuelven una imagen en blanco de unos cientos de bytes.
const EMPTY_BYTES = 1000;

export default function HistoricOrtho({ lon, lat, compact }: { lon: number; lat: number; compact?: boolean }) {
  const [sel, setSel] = useState<number | null>(null);
  const [thumbs, setThumbs] = useState<Record<number, string | "vacio" | "error">>({});
  const picked = useRef(false);
  const big = compact ? { w: 320, h: 200 } : { w: 480, h: 300 };

  useEffect(() => {
    // Miniaturas pedidas solo para esta vivienda; el IGN permite CORS, así que se puede saber qué años están vacíos.
    let alive = true;
    const urls: string[] = [];
    picked.current = false;
    setSel(null);
    setThumbs({});
    YEARS.forEach(async (y) => {
      let v: string | "vacio" | "error";
      try {
        const r = await fetch(url(y, lon, lat, 96, 64));
        const b = await r.blob();
        if (!r.ok) v = "error";
        else if (b.size < EMPTY_BYTES) v = "vacio";
        else { v = URL.createObjectURL(b); urls.push(v); }
      } catch { v = "error"; }
      if (!alive) return;
      setThumbs((t) => {
        const next = { ...t, [y]: v };
        if (!picked.current) {
          // El año seleccionado por defecto es el más reciente con vuelo, cuando ya se sabe.
          for (const yy of YEARS) {
            const st = next[yy];
            if (st === undefined) break;
            if (st !== "vacio" && st !== "error") { setSel(yy); picked.current = true; break; }
          }
        }
        return next;
      });
    });
    return () => { alive = false; urls.forEach((u) => URL.revokeObjectURL(u)); };
  }, [lon, lat]);

  const withFlight = YEARS.filter((y) => thumbs[y] && thumbs[y] !== "vacio" && thumbs[y] !== "error").length;
  const done = Object.keys(thumbs).length === YEARS.length;
  return (
    <div>
      <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100" style={{ aspectRatio: `${big.w} / ${big.h}` }}>
        {sel !== null ? (
          <img key={sel} src={url(sel, lon, lat, big.w, big.h)} alt={`Ortofoto ${sel} de la parcela`} width={big.w} height={big.h} className="block h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">{done ? "No hay ortofotos de esta zona." : "Buscando los vuelos disponibles…"}</div>
        )}
        <span className="pointer-events-none absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.35)]" aria-hidden />
        {sel !== null && <span className="absolute left-2 top-2 rounded-md bg-black/55 px-1.5 py-0.5 text-xs font-medium text-white">{sel}</span>}
      </div>
      <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1" role="listbox" aria-label="Año del vuelo">
        {YEARS.map((y) => {
          const t = thumbs[y];
          const ok = t && t !== "vacio" && t !== "error";
          return (
            <button key={y} role="option" aria-selected={sel === y} disabled={!ok} onClick={() => { picked.current = true; setSel(y); }}
              title={t === "vacio" ? `Sin vuelo en ${y} en esta zona` : t === "error" ? `El IGN no respondió para ${y}` : String(y)}
              className={clsx("relative h-12 w-[72px] shrink-0 overflow-hidden rounded-lg border bg-slate-100 text-[11px]", sel === y ? "border-principal ring-2 ring-principal" : "border-slate-200", ok ? "hover:border-slate-400" : "cursor-default")}>
              {ok ? <img src={t} alt="" width={96} height={64} className="block h-full w-full object-cover" /> : <span className="flex h-full items-start justify-center pt-1 text-slate-400">{t === undefined ? "…" : t === "error" ? "sin respuesta" : "sin vuelo"}</span>}
              <span className={clsx("absolute inset-x-0 bottom-0 text-center", ok ? "bg-black/50 text-white" : "text-slate-500")}>{y}</span>
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        Ortofotos históricas PNOA · © Instituto Geográfico Nacional (CC BY 4.0).{done ? ` ${withFlight} años con vuelo en esta zona.` : ""} Compara años para ver si el tejado se deteriora o la vegetación invade el patio.
      </p>
    </div>
  );
}
