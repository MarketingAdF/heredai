"use client";
import { useState } from "react";

/** Barras verticales de una sola serie (un tono, sin leyenda), con tooltip y vista de tabla. */
export function DailyBars({ data, valueKey, label, color = "var(--color-principal)" }: { data: Array<Record<string, number | string>>; valueKey: string; label: string; color?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...data.map((d) => Number(d[valueKey]) || 0));
  if (!data.length) return <div className="py-8 text-center text-sm text-slate-500">Sin actividad registrada en el periodo.</div>;
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button className="text-xs text-slate-500 underline-offset-2 hover:underline" onClick={() => setTable((t) => !t)}>{table ? "Ver gráfico" : "Ver tabla"}</button>
      </div>
      {table ? (
        <table className="w-full text-xs">
          <thead className="text-left text-slate-500"><tr><th className="py-1">Día</th><th className="text-right">{label}</th></tr></thead>
          <tbody>{data.map((d) => <tr key={String(d.day)} className="table-row"><td className="py-1">{String(d.day)}</td><td className="text-right tabular-nums">{d[valueKey]}</td></tr>)}</tbody>
        </table>
      ) : (
        <div className="relative">
          <div className="flex h-40 items-end gap-[2px] border-b border-slate-200">
            {data.map((d, i) => {
              const v = Number(d[valueKey]) || 0;
              return (
                <div key={String(d.day)} className="flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                  <div className="w-full rounded-t-[4px] transition-opacity" style={{ height: `${(v / max) * 100}%`, minHeight: v ? 2 : 0, background: color, opacity: hover === null || hover === i ? 1 : 0.45 }} />
                </div>
              );
            })}
          </div>
          {hover !== null && (
            <div className="pointer-events-none absolute -top-2 rounded-lg bg-slate-900 px-2 py-1 text-[11px] text-white shadow" style={{ left: `${(hover / data.length) * 100}%` }}>
              {String(data[hover].day)} · {label}: <b>{data[hover][valueKey]}</b>
            </div>
          )}
          <div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>{String(data[0].day)}</span><span>{String(data[data.length - 1].day)}</span></div>
        </div>
      )}
    </div>
  );
}

/** Barras horizontales con etiqueta directa (la identidad nunca depende solo del color). */
export function HBars({ rows }: { rows: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1.5">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] items-center gap-2 text-xs" title={`${r.label}: ${r.value}`}>
          <span className="truncate text-slate-600">{r.label}</span>
          <div className="h-2.5 rounded-full bg-slate-100"><div className="h-2.5 rounded-full" style={{ width: `${(r.value / max) * 100}%`, minWidth: r.value ? 4 : 0, background: r.color ?? "var(--color-principal)" }} /></div>
          <span className="text-right font-medium tabular-nums text-slate-800">{r.value}</span>
        </div>
      ))}
    </div>
  );
}
