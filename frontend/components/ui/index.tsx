"use client";
import clsx from "clsx";
import { Loader2, X } from "lucide-react";
import { useEffect } from "react";
import { LEVEL_COLORS, LEVEL_LABELS } from "@/lib/overlays";
import { EVIDENCE_LABELS } from "@/lib/format";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx("animate-spin text-slate-400", className ?? "h-4 w-4")} />;
}

export function Empty({ icon, title, children }: { icon?: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && <div className="mb-1 rounded-2xl bg-slate-100 p-3 text-slate-500">{icon}</div>}
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      {children && <div className="max-w-md text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function ErrorBox({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof Error ? error.message : String(error);
  return <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{msg}</div>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "ok"; children: React.ReactNode }) {
  const cls = { info: "border-sky-200 bg-sky-50 text-sky-800", warn: "border-amber-200 bg-amber-50 text-amber-900", ok: "border-emerald-200 bg-emerald-50 text-emerald-800" }[tone];
  return <div className={clsx("rounded-xl border px-3 py-2 text-[13px] leading-relaxed", cls)}>{children}</div>;
}

export function Stat({ label, value, hint, accent }: { label: string; value: React.ReactNode; hint?: React.ReactNode; accent?: string }) {
  return (
    <div className="panel p-4">
      <div className="label">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight" style={accent ? { color: accent } : undefined}>{value}</div>
      {hint && <div className="mt-1 text-xs text-slate-500">{hint}</div>}
    </div>
  );
}

export function ScoreBar({ label, value, color, sub }: { label: string; value: number | null | undefined; color: string; sub?: string }) {
  const v = value ?? null;
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-slate-600">{label}</span>
        <span className="tabular-nums font-semibold text-slate-900">{v === null ? "—" : Math.round(v)}<span className="text-slate-400">/100</span></span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full transition-all" style={{ width: `${v ?? 0}%`, background: color }} />
      </div>
      {sub && <div className="mt-0.5 text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}

export function LevelBadge({ level }: { level: string | null | undefined }) {
  if (!level) return <span className="chip bg-slate-100 text-slate-500">Sin evaluar</span>;
  const c = LEVEL_COLORS[level] ?? "#64748b";
  return (
    <span className="chip" style={{ background: `${c}22`, color: c }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {LEVEL_LABELS[level] ?? level}
    </span>
  );
}

export function EvidenceBadge({ level }: { level: string }) {
  const cls: Record<string, string> = {
    hecho_acreditado: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    indicio: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
    hipotesis: "bg-violet-50 text-violet-700 ring-1 ring-violet-200",
    pendiente: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
  };
  return <span className={clsx("chip", cls[level] ?? cls.pendiente)}>{EVIDENCE_LABELS[level] ?? level}</span>;
}

export function StageBadge({ stage }: { stage: { label: string; color: string } | null | undefined }) {
  if (!stage) return null;
  return (
    <span className="chip" style={{ background: `${stage.color}22`, color: stage.color }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: stage.color }} />
      {stage.label}
    </span>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-slate-900/40 p-4 pt-[8vh] backdrop-blur-sm" onMouseDown={onClose}>
      <div className={clsx("panel w-full p-5", wide ? "max-w-3xl" : "max-w-lg")} onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold">{title}</h3>
          <button className="btn-ghost p-1.5" onClick={onClose} aria-label="Cerrar"><X className="h-4 w-4" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="label mb-1 block">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1.5 text-sm">
      <span className="shrink-0 text-slate-500">{k}</span>
      <span className="text-right font-medium text-slate-800">{v ?? "—"}</span>
    </div>
  );
}
