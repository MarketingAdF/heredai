"use client";
import { useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { CaseDetail, LegalTask } from "@/lib/types";
import { fmtDate, fmtEur, TASK_STATUS_LABELS } from "@/lib/format";
import { Empty, ErrorBox, Field, Modal, Spinner } from "@/components/ui";

type Template = { title: string; official_url: string | null; cost_estimate_eur: number | null; legal_basis: string; instructions: string };

export function TaskRow({ t, onChange, showCase }: { t: LegalTask; onChange: () => void; showCase?: boolean }) {
  const user = useUser();
  const [result, setResult] = useState(t.result ?? "");
  async function patch(json: Record<string, unknown>) {
    await api(`/legal-tasks/${t.id}`, { method: "PATCH", json });
    onChange();
  }
  return (
    <details className="rounded-xl border border-slate-100 p-3 text-sm open:bg-slate-50/50">
      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{t.title}{showCase && t.case_code ? <span className="ml-2 font-mono text-xs text-slate-400">{t.case_code}</span> : null}</span>
        <span className="flex items-center gap-2 text-xs text-slate-500">
          {t.due_date && <span>vence {fmtDate(t.due_date)}</span>}
          {t.cost_estimate_eur !== null && <span>{fmtEur(t.cost_estimate_eur)}</span>}
          <span className={`chip ${t.status === "completada" ? "bg-emerald-50 text-emerald-700" : t.status === "cancelada" ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-700"}`}>{TASK_STATUS_LABELS[t.status] ?? t.status}</span>
        </span>
      </summary>
      <div className="mt-3 space-y-2 text-[13px]">
        {t.legal_basis && <div><span className="label">Base jurídica</span><div>{t.legal_basis}</div></div>}
        {t.instructions && <div><span className="label">Instrucciones</span><div className="whitespace-pre-wrap">{t.instructions}</div></div>}
        {t.official_url && <a className="inline-flex items-center gap-1 text-brand-600 hover:underline" href={t.official_url} target="_blank" rel="noreferrer">Sede oficial <ExternalLink className="h-3 w-3" /></a>}
        {can(user, "agent") && (
          <div className="flex flex-wrap items-end gap-2 pt-1">
            <select className="input w-48" value={t.status} onChange={(e) => patch({ status: e.target.value })}>{Object.entries(TASK_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            <input className="input min-w-48 flex-1" placeholder="Resultado" value={result} onChange={(e) => setResult(e.target.value)} />
            <button className="btn-outline" onClick={() => patch({ result })}>Guardar resultado</button>
          </div>
        )}
      </div>
    </details>
  );
}

export default function TasksTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  return (
    <section className="panel p-5">
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="font-semibold">Tareas legales y administrativas</h3>
          <p className="text-xs text-slate-500">Gestiones manuales con base jurídica. La plataforma no automatiza decisiones jurídicas ni solicita documentos por ti.</p>
        </div>
        {can(user, "agent") && <button className="btn-outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nueva tarea</button>}
      </div>
      {c.legal_tasks.length === 0 ? <Empty title="Sin tareas" /> : <div className="space-y-2">{c.legal_tasks.map((t) => <TaskRow key={t.id} t={t} onChange={reload} />)}</div>}
      {open && <NewTask caseId={c.id} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
    </section>
  );
}

function NewTask({ caseId, onClose, onDone }: { caseId: string; onClose: () => void; onDone: () => void }) {
  const tpl = useApi<Record<string, Template>>("/legal-task-templates");
  const [kind, setKind] = useState("nota_simple");
  const [due, setDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const t = tpl.data?.[kind];
  return (
    <Modal open onClose={onClose} title="Nueva tarea legal" wide>
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await api(`/cases/${caseId}/legal-tasks`, { method: "POST", json: { kind, due_date: due || null } }); onDone(); } catch (err) { setError(err); } finally { setBusy(false); }
      }}>
        <Field label="Tipo de gestión"><select className="input" value={kind} onChange={(e) => setKind(e.target.value)}>{tpl.data && Object.entries(tpl.data).map(([k, v]) => <option key={k} value={k}>{v.title}</option>)}</select></Field>
        {t && (
          <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-[13px]">
            <div><span className="label">Base jurídica</span><div>{t.legal_basis}</div></div>
            <div><span className="label">Instrucciones</span><div className="whitespace-pre-wrap">{t.instructions}</div></div>
            <div className="flex gap-4 text-xs text-slate-500">{t.cost_estimate_eur !== null && <span>Coste orientativo: {fmtEur(t.cost_estimate_eur)}</span>}{t.official_url && <a className="text-brand-600 hover:underline" href={t.official_url} target="_blank" rel="noreferrer">{t.official_url}</a>}</div>
          </div>
        )}
        <Field label="Fecha límite"><input className="input" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Crear tarea</button></div>
      </form>
    </Modal>
  );
}
