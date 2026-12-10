"use client";
import { useState } from "react";
import clsx from "clsx";
import { Check } from "lucide-react";
import { BASE_STYLES, type BaseStyle } from "@/lib/mapStyles";

function Thumb({ s, size = 56 }: { s: BaseStyle; size?: number }) {
  const t = s.thumb;
  return (
    <svg width={size} height={size} viewBox="0 0 56 56" className="block">
      <rect width="56" height="56" fill={t.bg} />
      <path d="M0 38 C14 30 22 44 56 30 L56 56 L0 56Z" fill={t.b} />
      <rect x="6" y="6" width="18" height="14" rx="2" fill={t.a} />
      <rect x="30" y="10" width="20" height="10" rx="2" fill={t.a} />
      <path d="M0 26 L56 18" stroke={t.road} strokeWidth="3" />
      <path d="M22 0 L30 56" stroke={t.road} strokeWidth="2" />
      {s.id === "catastral" && (
        <g stroke={t.road} strokeWidth="0.8" fill="none">
          <rect x="4" y="28" width="12" height="10" /><rect x="16" y="28" width="10" height="10" /><rect x="34" y="24" width="14" height="12" />
        </g>
      )}
      {s.id === "terreno" && <path d="M4 50 L18 30 L26 40 L38 22 L52 50Z" fill="#00000022" />}
    </svg>
  );
}

export default function StyleSwitcher({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const current = BASE_STYLES.find((s) => s.id === value) ?? BASE_STYLES[0];
  return (
    <div className="pointer-events-auto relative">
      {open && (
        <div className="glass absolute bottom-[76px] left-0 w-[min(92vw,420px)] p-3">
          <div className="label mb-2 px-1">Vista del mapa</div>
          <div className="grid grid-cols-4 gap-2">
            {BASE_STYLES.map((s) => (
              <button
                key={s.id}
                onClick={() => {
                  onChange(s.id);
                  setOpen(false);
                }}
                title={s.description}
                className={clsx("group rounded-xl p-1 text-center transition hover:bg-slate-100", s.id === value && "bg-slate-100 ring-2 ring-principal")}
              >
                <div className="relative mx-auto overflow-hidden rounded-lg ring-1 ring-black/10">
                  <Thumb s={s} size={72} />
                  {s.id === value && (
                    <span className="absolute right-1 top-1 rounded-full bg-brand-600 p-0.5 text-white"><Check className="h-3 w-3" /></span>
                  )}
                </div>
                <div className="mt-1 text-[11px] font-medium text-slate-700">{s.label}</div>
              </button>
            ))}
          </div>
          {current.note && <p className="mt-2 px-1 text-[11px] text-slate-500">{current.note}</p>}
        </div>
      )}
      <button onClick={() => setOpen((v) => !v)} className="glass flex items-center gap-2 p-1.5 pr-3 transition hover:scale-[1.02]" title="Cambiar vista">
        <span className="overflow-hidden rounded-xl ring-1 ring-black/10"><Thumb s={current} size={52} /></span>
        <span className="text-left">
          <span className="block text-[10px] uppercase tracking-wide text-slate-500">Vista</span>
          <span className="block text-sm font-semibold">{current.label}</span>
        </span>
      </button>
    </div>
  );
}
