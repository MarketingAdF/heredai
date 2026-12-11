"use client";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { SlidersHorizontal, X } from "lucide-react";
import { LEVEL_COLORS, LEVEL_LABELS } from "@/lib/overlays";

export type CaseFilterValue = { stages: string[]; contact: "" | "si" | "no"; levels: string[] };
export const EMPTY_CASE_FILTER: CaseFilterValue = { stages: [], contact: "", levels: [] };

type Props = { features: GeoJSON.Feature[]; value: CaseFilterValue; onChange: (v: CaseFilterValue) => void };

/** ¿Pasa el expediente (punto del mapa) el filtro? */
export function matchCaseFilter(f: GeoJSON.Feature, v: CaseFilterValue): boolean {
  const p = (f.properties ?? {}) as Record<string, unknown>;
  if (v.stages.length && !v.stages.includes(String(p.stage))) return false;
  if (v.contact === "si" && !p.contact_known) return false;
  if (v.contact === "no" && p.contact_known) return false;
  if (v.levels.length && !v.levels.includes(String(p.abandonment_level))) return false;
  return true;
}

export function activeFilters(v: CaseFilterValue): number {
  return v.stages.length + (v.contact ? 1 : 0) + v.levels.length;
}

const toggle = (arr: string[], k: string) => (arr.includes(k) ? arr.filter((x) => x !== k) : [...arr, k]);

export default function CaseFilter({ features, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const n = activeFilters(value);
  const shown = features.filter((f) => matchCaseFilter(f, value)).length;

  // Estados y niveles presentes en los expedientes, con su recuento.
  const stages = useMemo(() => {
    const m = new Map<string, { label: string; color: string; n: number }>();
    for (const f of features) {
      const p = (f.properties ?? {}) as Record<string, string>;
      const cur = m.get(p.stage) ?? { label: p.stage_label ?? p.stage, color: p.color ?? "#94a3b8", n: 0 };
      cur.n++;
      m.set(p.stage, cur);
    }
    return [...m.entries()];
  }, [features]);
  const levels = useMemo(() => {
    const m: Record<string, number> = {};
    for (const f of features) {
      const k = String((f.properties as Record<string, unknown> | null)?.abandonment_level || "");
      if (k) m[k] = (m[k] ?? 0) + 1;
    }
    return Object.keys(LEVEL_LABELS).filter((k) => m[k]).map((k) => [k, m[k]] as const);
  }, [features]);
  const known = features.filter((f) => (f.properties as Record<string, unknown> | null)?.contact_known).length;

  const pill = (on: boolean) =>
    `chip whitespace-nowrap px-3 py-1.5 text-xs transition ${on ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50"}`;

  const cuerpo = (
    <>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <div className="text-base font-semibold">Filtrar expedientes</div>
                <div className="text-xs text-slate-500">{shown} de {features.length} en el mapa</div>
              </div>
              <button className="btn-ghost p-1.5" onClick={() => setOpen(false)} aria-label="Cerrar filtros"><X className="h-4 w-4" /></button>
            </div>

            <div className="mb-1.5 text-sm font-medium">Estado</div>
            <div className="mb-4 flex flex-wrap gap-1.5">
              {stages.length === 0 && <span className="text-xs text-slate-500">Todavía no hay expedientes en el mapa.</span>}
              {stages.map(([k, s]) => {
                const on = value.stages.includes(k);
                return (
                  <button key={k} className={pill(on)} style={on ? { background: s.color } : undefined} onClick={() => onChange({ ...value, stages: toggle(value.stages, k) })}>
                    {!on && <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />} {s.label} <span className="opacity-60">{s.n}</span>
                  </button>
                );
              })}
            </div>

            <div className="mb-1.5 text-sm font-medium">Contacto</div>
            <div className="mb-4 flex flex-wrap gap-1.5">
              <button className={pill(value.contact === "")} onClick={() => onChange({ ...value, contact: "" })}>Todos</button>
              <button className={pill(value.contact === "si")} onClick={() => onChange({ ...value, contact: "si" })}>Contacto conocido <span className="opacity-60">{known}</span></button>
              <button className={pill(value.contact === "no")} onClick={() => onChange({ ...value, contact: "no" })}>Sin contacto <span className="opacity-60">{features.length - known}</span></button>
            </div>

            {levels.length > 0 && (
              <>
                <div className="mb-1.5 text-sm font-medium">Indicios de desuso</div>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {levels.map(([k, c]) => (
                    <button key={k} className={pill(value.levels.includes(k))} onClick={() => onChange({ ...value, levels: toggle(value.levels, k) })}>
                      <span className="h-2 w-2 rounded-full" style={{ background: LEVEL_COLORS[k] }} /> {LEVEL_LABELS[k]} <span className="opacity-60">{c}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            <p className="mb-4 text-[11px] text-slate-500">«Contacto conocido»: persona o canal anotados en la ficha, o una vía de contacto con la identidad confirmada por una persona.</p>
            <div className="flex gap-2">
              <button className="btn-outline flex-1" disabled={!n} onClick={() => onChange(EMPTY_CASE_FILTER)}>Quitar filtros</button>
              <button className="btn-primary flex-1" onClick={() => setOpen(false)}>Ver {shown}</button>
            </div>
    </>
  );

  return (
    <div className="pointer-events-auto relative">
      <button
        className={`glass flex items-center gap-2 px-3 py-2 text-xs font-medium ${n ? "text-principal" : "text-slate-700"}`}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
      >
        <SlidersHorizontal className="h-3.5 w-3.5" /> Filtrar
        {n > 0 && <span className="rounded-full bg-principal px-1.5 text-[10px] leading-4 text-white">{n}</span>}
      </button>

      {open && (
        <>
          {/* Escritorio: panel bajo el botón. */}
          <div className="absolute left-0 z-50 mt-2 hidden max-h-[70vh] w-96 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:block">{cuerpo}</div>
          {/* Móvil: hoja inferior por encima de todo (fuera del mapa, para que no la tape nada). */}
          {mounted && createPortal(
            <div className="sm:hidden">
              <div className="fixed inset-0 z-[90] bg-black/30" onClick={() => setOpen(false)} />
              <div className="fixed inset-x-0 bottom-0 z-[91] max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-2xl">{cuerpo}</div>
            </div>,
            document.body,
          )}
        </>
      )}
    </div>
  );
}
