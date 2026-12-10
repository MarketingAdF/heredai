"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Calendar, Home, MapPin } from "lucide-react";
import type { CaseSummary } from "@/lib/types";
import { attachmentUrl } from "@/lib/api";
import { fmtDate, fmtEur, fmtM2, OWNER_STATUS_LABELS } from "@/lib/format";
import { LevelBadge, StageBadge } from "./ui";

function Score({ label, v, color, letter }: { label: string; v: number | null; color: string; letter: string }) {
  return (
    <div className="flex items-center gap-2" title={label}>
      <span className="flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-bold text-white" style={{ background: color }}>{letter}</span>
      <div className="min-w-0 flex-1">
        <div className="flex justify-between text-[11px]"><span className="truncate text-slate-500">{label}</span><span className="font-semibold tabular-nums">{v === null ? "—" : Math.round(v)}</span></div>
        <div className="mt-0.5 h-1 rounded-full bg-slate-100"><div className="h-1 rounded-full" style={{ width: `${v ?? 0}%`, background: color }} /></div>
      </div>
    </div>
  );
}

export function Cover({ id, className }: { id: string | null; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    let u: string | null = null;
    attachmentUrl(id).then((x) => { u = x; setUrl(x); }).catch(() => undefined);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [id]);
  if (!url) return <div className={`flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-400 ${className ?? ""}`}><Home className="h-6 w-6" /></div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" className={`object-cover ${className ?? ""}`} />;
}

export default function CaseCard({ c }: { c: CaseSummary }) {
  return (
    <Link href={`/expedientes/${c.id}`} className="panel group flex gap-4 p-3 transition hover:-translate-y-0.5 hover:shadow-lg">
      <Cover id={c.cover_attachment_id} className="h-28 w-28 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="font-mono text-[11px] text-slate-400">{c.code} · {c.cadastral_ref ?? "sin RC"}</div>
            <div className="truncate font-semibold group-hover:text-brand-700">{c.title}</div>
            <div className="flex items-center gap-1 truncate text-xs text-slate-500"><MapPin className="h-3 w-3" />{[c.municipality, c.province].filter(Boolean).join(" · ") || "—"}</div>
          </div>
          <StageBadge stage={c.stage} />
        </div>
        <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <Score letter="A" label="Abandono" v={c.scores.abandonment} color="#ef4444" />
          <Score letter="B" label="Complejidad legal" v={c.scores.legal_complexity} color="#8b5cf6" />
          <Score letter="C" label="Interés comercial" v={c.scores.commercial} color="#10b981" />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          <LevelBadge level={c.scores.abandonment_level} />
          {c.owner_status && <span>{OWNER_STATUS_LABELS[c.owner_status] ?? c.owner_status}</span>}
          {c.built_area_m2 ? <span>{fmtM2(c.built_area_m2)}</span> : null}
          {c.year_built ? <span>{c.year_built}</span> : null}
          {c.prices?.asking_price ? <span>{fmtEur(c.prices.asking_price)}</span> : null}
          {c.contact?.next_followup_at && <span className="flex items-center gap-1 text-amber-700"><Calendar className="h-3 w-3" /> {fmtDate(c.contact.next_followup_at)}</span>}
          {c.next_action && <span className="truncate text-slate-600">→ {c.next_action}</span>}
        </div>
      </div>
    </Link>
  );
}
