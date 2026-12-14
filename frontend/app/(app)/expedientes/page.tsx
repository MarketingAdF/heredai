"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, FilePlus2, Layers, Star } from "lucide-react";
import TopStar from "@/components/case/TopStar";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { CaseSummary, Stage } from "@/lib/types";
import { fmtDate, fmtEur, OWNER_STATUS_LABELS, relTime } from "@/lib/format";
import { Empty, ErrorBox, Field, LevelBadge, Modal, PageHeader, Spinner, StageBadge } from "@/components/ui";

export default function CasesPage() {
  const router = useRouter();
  const user = useUser();
  const [stage, setStage] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("actualizados");
  const [contact, setContact] = useState<"" | "true" | "false">("");
  const [onlyTop, setOnlyTop] = useState(false);
  const [recalc, setRecalc] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const stages = useApi<Stage[]>("/pipeline-stages");
  const all = useApi<{ total: number; items: CaseSummary[] }>("/cases?limit=500&sort=actualizados");
  const qs = useMemo(() => {
    const p = new URLSearchParams({ sort, limit: "500" });
    if (stage) p.set("stage", stage);
    if (q.trim()) p.set("q", q.trim());
    if (contact) p.set("contact_known", contact);
    if (onlyTop) p.set("top", "true");
    return p.toString();
  }, [stage, q, sort, contact, onlyTop]);
  const { data, error, loading } = useApi<{ total: number; items: CaseSummary[] }>(`/cases?${qs}`);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    all.data?.items.forEach((c) => { if (c.stage) m[c.stage.key] = (m[c.stage.key] ?? 0) + 1; });
    return m;
  }, [all.data]);

  async function recalcular() {
    setRecalc("Calculando…");
    try {
      await api("/cases/oportunidades/recalcular", { method: "POST" });
      setRecalc("En marcha: calle, comercio y valor de cada expediente. Tarda unos minutos; recarga la página después.");
    } catch (e) {
      setRecalc(e instanceof Error ? e.message : "No se pudo lanzar el cálculo.");
    }
  }

  function exportCsv() {
    if (!data) return;
    const cols = ["code", "title", "cadastral_ref", "municipality", "province", "stage", "owner_status", "abandonment", "legal_complexity", "commercial", "research", "asking_price", "next_action", "updated_at"];
    const rows = data.items.map((c) => [c.code, c.title, c.cadastral_ref, c.municipality, c.province, c.stage?.label, c.owner_status, c.scores.abandonment, c.scores.legal_complexity, c.scores.commercial, c.scores.research, c.prices.asking_price, c.next_action, c.updated_at]);
    const csv = [cols, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `expedientes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <>
      <PageHeader
        title="CRM · Expedientes"
        subtitle="Gestión de inmuebles investigados, estados comerciales y seguimiento."
        actions={
          <>
            {can(user, "analyst") && <button className="btn-outline" onClick={recalcular} title="Analiza la calle, el comercio y el valor de todos los expedientes y recalcula las estrellas"><Star className="h-4 w-4" /> Recalcular oportunidades</button>}
            <button className="btn-outline" onClick={exportCsv} disabled={!data?.items.length}><Download className="h-4 w-4" /> CSV</button>
            {can(user, "agent") && <button className="btn-brand" onClick={() => setOpen(true)}><FilePlus2 className="h-4 w-4" /> Nueva ficha</button>}
          </>
        }
      />
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1">
        <button onClick={() => setStage("")} className={`chip whitespace-nowrap px-3 py-1.5 text-xs ${stage === "" ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
          Todos <span className="opacity-60">{all.data?.total ?? ""}</span>
        </button>
        {stages.data?.filter((s) => s.active !== false).map((s) => (
          <button key={s.id} onClick={() => setStage(s.key)} className={`chip whitespace-nowrap px-3 py-1.5 text-xs ${stage === s.key ? "text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`} style={stage === s.key ? { background: s.color } : undefined}>
            {s.label} <span className="opacity-60">{counts[s.key] ?? 0}</span>
          </button>
        ))}
      </div>
      <div className="panel overflow-hidden">
        <div className="flex flex-wrap gap-2 border-b border-slate-100 p-3">
          <input className="input w-full sm:max-w-sm" placeholder="Filtrar por código, título, dirección o RC…" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input min-w-0 flex-1 sm:w-48 sm:flex-none" value={contact} onChange={(e) => setContact(e.target.value as "" | "true" | "false")} aria-label="Filtrar por contacto">
            <option value="">Contacto: todos</option>
            <option value="true">Contacto conocido</option>
            <option value="false">Sin contacto</option>
          </select>
          <button type="button" onClick={() => { setOnlyTop((v) => !v); if (!onlyTop) setSort("interes"); }} aria-pressed={onlyTop}
            className={`chip flex items-center gap-1 whitespace-nowrap px-3 py-1.5 text-xs ${onlyTop ? "bg-principal text-[#f3d27a]" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            <Star className={`h-3.5 w-3.5 ${onlyTop ? "fill-current" : ""}`} /> Solo oportunidades top
          </button>
          <select className="input min-w-0 flex-1 sm:w-56 sm:flex-none" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar">
            <option value="actualizados">Actualizados recientemente</option>
            <option value="recientes">Más recientes</option>
            <option value="abandono">Índice de desuso</option>
            <option value="complejidad">Complejidad legal</option>
            <option value="interes">Interés comercial</option>
            <option value="seguimiento">Próximo seguimiento</option>
            <option value="prioridad">Prioridad</option>
          </select>
        </div>
        {recalc && <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-900">{recalc}</p>}
        <ErrorBox error={error} />
        {loading && !data ? (
          <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>
        ) : data && data.items.length === 0 ? (
          <Empty icon={<Layers className="h-5 w-5" />} title={onlyTop ? "Ninguna oportunidad top todavía" : "No hay expedientes"}>Crea una ficha desde el mapa seleccionando una parcela o con una referencia catastral.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Expediente</th>
                  <th className="px-3 py-2.5">Estado</th>
                  <th className="px-3 py-2.5">Titularidad</th>
                  <th className="px-3 py-2.5 text-center">A</th>
                  <th className="px-3 py-2.5 text-center">B</th>
                  <th className="px-3 py-2.5 text-center">C</th>
                  <th className="px-3 py-2.5">Precio pedido</th>
                  <th className="px-3 py-2.5">Seguimiento</th>
                  <th className="px-3 py-2.5">Actualizado</th>
                </tr>
              </thead>
              <tbody>
                {data?.items.map((c) => (
                  <tr key={c.id} className="table-row cursor-pointer" onClick={() => router.push(`/expedientes/${c.id}`)}>
                    <td className="px-4 py-2.5">
                      <Link href={`/expedientes/${c.id}`} className="font-medium hover:text-brand-700">{c.title}</Link>
                      {c.scores.top && <TopStar className="ml-2 align-middle" />}
                      <div className="font-mono text-[11px] text-slate-400">{c.code} · {c.cadastral_ref ?? "—"} · {c.municipality ?? "—"}</div>
                    </td>
                    <td className="px-3 py-2.5"><StageBadge stage={c.stage} /></td>
                    <td className="max-w-48 truncate px-3 py-2.5 text-xs text-slate-600">{c.owner_status ? OWNER_STATUS_LABELS[c.owner_status] ?? c.owner_status : "—"}</td>
                    <td className="px-3 py-2.5 text-center tabular-nums"><div>{c.scores.abandonment ?? "—"}</div><LevelBadge level={c.scores.abandonment_level} /></td>
                    <td className="px-3 py-2.5 text-center tabular-nums">{c.scores.legal_complexity ?? "—"}</td>
                    <td className="px-3 py-2.5 text-center tabular-nums">{c.scores.commercial ?? "—"}</td>
                    <td className="px-3 py-2.5 tabular-nums">{fmtEur(c.prices.asking_price)}</td>
                    <td className="px-3 py-2.5 text-xs">{fmtDate(c.contact.next_followup_at)}</td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">{relTime(c.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <NewCaseModal open={open} onClose={() => setOpen(false)} onCreated={(id) => router.push(`/expedientes/${id}`)} />
    </>
  );
}

function NewCaseModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const [rc, setRc] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Se consulta primero el Catastro para que la ficha nazca con datos oficiales.
      await api(`/catastro/parcel/${encodeURIComponent(rc.trim())}`).catch(() => undefined);
      const c = await api<CaseSummary>("/cases", { method: "POST", json: { cadastral_ref: rc.trim(), title: title.trim() || undefined } });
      onCreated(c.id);
    } catch (err) {
      const d = (err as { detail?: { case_id?: string } }).detail;
      if (d && typeof d === "object" && d.case_id) onCreated(d.case_id);
      else setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Nueva ficha por referencia catastral">
      <form onSubmit={submit} className="space-y-3">
        <Field label="Referencia catastral (14 o 20 caracteres)">
          <input className="input font-mono uppercase" value={rc} onChange={(e) => setRc(e.target.value)} required minLength={14} maxLength={20} placeholder="9396307TN8199N" />
        </Field>
        <Field label="Título (opcional)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Crear</button></div>
      </form>
    </Modal>
  );
}
