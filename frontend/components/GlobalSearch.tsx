"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, FileText, Hash, MapPin, Search } from "lucide-react";
import { api } from "@/lib/api";
import type { SearchHit } from "@/lib/types";
import { Spinner } from "./ui";

/** Evento global que el mapa escucha para volar a un resultado. */
export const FLY_EVENT = "ii:fly";
export type FlyDetail = { lon?: number; lat?: number; bbox?: [number, number, number, number]; rc?: string | null; zoom?: number; select?: boolean };

export function flyTo(detail: FlyDetail) {
  window.dispatchEvent(new CustomEvent<FlyDetail>(FLY_EVENT, { detail }));
}

const ICONS: Record<string, React.ReactNode> = {
  address: <MapPin className="h-4 w-4" />,
  rc: <Hash className="h-4 w-4" />,
  case: <FileText className="h-4 w-4" />,
  municipality: <Building2 className="h-4 w-4" />,
};

export default function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        setHits(await api<SearchHit[]>(`/search?q=${encodeURIComponent(q.trim())}`));
        setActive(0);
      } catch {
        setHits([]);
      } finally {
        setLoading(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [q]);

  function choose(h: SearchHit) {
    setOpen(false);
    if (h.type === "case" && h.case_id) {
      router.push(`/expedientes/${h.case_id}`);
      return;
    }
    const go = () => {
      if (h.type === "municipality" && h.bbox) flyTo({ bbox: h.bbox });
      else if (h.type === "rc") flyTo({ rc: h.cadastral_ref, select: true });
      else if (h.lat !== undefined && h.lng !== undefined) flyTo({ lon: h.lng, lat: h.lat, zoom: 18, select: true });
    };
    if (window.location.pathname !== "/") {
      router.push("/");
      setTimeout(go, 600);
    } else go();
  }

  return (
    <div className="relative w-full max-w-xl">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 180)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, hits.length - 1));
          if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
          if (e.key === "Enter" && hits[active]) choose(hits[active]);
        }}
        placeholder="Buscar dirección, referencia catastral, expediente o municipio…"
        className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-16 text-sm outline-none transition focus:border-brand-500 focus:bg-white focus:ring-4 focus:ring-brand-100"
      />
      <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-2">
        {loading && <Spinner />}
        <kbd className="hidden rounded-md border border-slate-200 bg-white px-1.5 text-[10px] text-slate-400 sm:block">Ctrl K</kbd>
      </div>
      {open && q.trim().length >= 2 && (
        <div className="glass absolute left-0 right-0 top-12 z-50 max-h-[60vh] overflow-y-auto p-1.5">
          {hits.length === 0 && !loading && <div className="px-3 py-4 text-sm text-slate-500">Sin resultados.</div>}
          {hits.map((h, i) => (
            <button
              key={`${h.type}-${h.label}-${i}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(h)}
              onMouseEnter={() => setActive(i)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left ${i === active ? "bg-slate-100" : ""} ${h.type === "error" ? "opacity-70" : ""}`}
              disabled={h.type === "error"}
            >
              <span className="rounded-lg bg-white p-1.5 text-slate-500 ring-1 ring-slate-200">{ICONS[h.type] ?? <Search className="h-4 w-4" />}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{h.label}</span>
                {h.sublabel && <span className="block truncate text-xs text-slate-500">{h.sublabel}</span>}
              </span>
              {h.cadastral_ref && <span className="hidden font-mono text-[11px] text-slate-400 sm:block">{h.cadastral_ref}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
