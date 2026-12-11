"use client";
import clsx from "clsx";
import { Layers, X } from "lucide-react";
import { useState } from "react";
import { COVERAGE_COLORS, COVERAGE_LABELS, LEVEL_COLORS, LEVEL_LABELS, OVERLAYS, type OverlayKey } from "@/lib/overlays";

const GROUPS: Record<string, string> = { territorio: "Territorio", catastro: "Catastro", crm: "CRM", vista: "Vista" };

export default function LayerPanel({
  visibility,
  onToggle,
  terrain3d,
  onTerrain,
  defaultOpen = true,
}: {
  visibility: Record<OverlayKey, boolean>;
  onToggle: (k: OverlayKey) => void;
  terrain3d: boolean;
  onTerrain: (v: boolean) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (!open) {
    return (
      <button className="glass pointer-events-auto flex items-center gap-2 px-3 py-2 text-xs font-medium sm:text-sm" onClick={() => setOpen(true)}>
        <Layers className="h-4 w-4" /> Capas
      </button>
    );
  }
  return (
    <div className="glass pointer-events-auto w-72 max-w-[calc(100vw-1.5rem)] overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-sm font-semibold"><Layers className="h-4 w-4" /> Capas</div>
        <button className="btn-ghost p-1" onClick={() => setOpen(false)} aria-label="Ocultar capas"><X className="h-4 w-4" /></button>
      </div>
      <div className="max-h-[calc(100dvh-260px)] overflow-y-auto px-2 py-2">
        {Object.entries(GROUPS).map(([g, label]) => (
          <div key={g} className="mb-1">
            <div className="label px-2 pb-1 pt-2">{label}</div>
            {OVERLAYS.filter((o) => o.group === g).map((o) => (
              <label key={o.key} className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-100/80" title={o.hint}>
                <input type="checkbox" className="mt-0.5 accent-brand-600" checked={visibility[o.key]} onChange={() => onToggle(o.key)} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-medium leading-tight">{o.label}</span>
                  <span className="block text-[11px] leading-tight text-slate-500">{o.hint}</span>
                </span>
              </label>
            ))}
            {g === "vista" && (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 hover:bg-slate-100/80">
                <input type="checkbox" className="mt-0.5 accent-brand-600" checked={terrain3d} onChange={(e) => onTerrain(e.target.checked)} />
                <span>
                  <span className="block text-[13px] font-medium leading-tight">Relieve 3D</span>
                  <span className="block text-[11px] leading-tight text-slate-500">Elevación del terreno (Terrain Tiles)</span>
                </span>
              </label>
            )}
          </div>
        ))}
        <div className="mt-2 border-t border-slate-200/70 px-2 pt-3">
          <div className="label mb-1.5">Cobertura</div>
          <div className="grid grid-cols-1 gap-1">
            {Object.entries(COVERAGE_LABELS).map(([k, l]) => (
              <div key={k} className="flex items-center gap-2 text-[11px] text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm ring-1 ring-black/10" style={{ background: COVERAGE_COLORS[k] }} />
                {l}
              </div>
            ))}
          </div>
          <div className="label mb-1.5 mt-3">Indicios de desuso</div>
          <div className="grid grid-cols-1 gap-1 pb-2">
            {Object.entries(LEVEL_LABELS).map(([k, l]) => (
              <div key={k} className={clsx("flex items-center gap-2 text-[11px] text-slate-600")}>
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: LEVEL_COLORS[k] }} />
                {l}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
