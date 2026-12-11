"use client";
import { useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { can, useUser } from "@/lib/hooks";
import type { CaseDetail } from "@/lib/types";
import { EVIDENCE_LABELS, fmtDateTime } from "@/lib/format";
import { Empty, ErrorBox, EvidenceBadge, Field, Modal, Notice, Spinner } from "@/components/ui";

const KINDS: Record<string, string> = { anuncio_oficial: "Anuncio oficial (BOE)", visita: "Visita presencial", documento: "Documento", foto_fachada: "Foto de fachada", ortofoto: "Ortofoto", registro: "Registro", web: "Fuente web", catastro_dato: "Dato catastral", observacion: "Observación", ia_analisis: "Análisis IA" };

export default function EvidenceTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const [open, setOpen] = useState(false);
  const [ai, setAi] = useState<{ busy: boolean; error: unknown; summary?: string }>({ busy: false, error: null });

  async function runAi() {
    setAi({ busy: true, error: null });
    try {
      const r = await api<{ summary: string }>(`/cases/${c.id}/ai-analysis`, { method: "POST" });
      setAi({ busy: false, error: null, summary: r.summary });
      reload();
    } catch (e) {
      setAi({ busy: false, error: e });
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Evidencias</h3>
          <div className="flex gap-2">
            {can(user, "analyst") && <button className="btn-outline" onClick={runAi} disabled={ai.busy}>{ai.busy ? <Spinner className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} Analizar ortofoto (IA)</button>}
            {can(user, "agent") && <button className="btn-outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Añadir evidencia</button>}
          </div>
        </div>
        <ErrorBox error={ai.error} />
        {ai.summary && <Notice tone="ok">{ai.summary}</Notice>}
        <p className="mb-3 text-xs text-slate-500">El análisis de imagen usa la ortofoto PNOA y un modelo multimodal; solo valora indicios exteriores, nunca afirma que la vivienda esté en desuso. Requiere ANTHROPIC_API_KEY y presupuesto «ia» autorizado.</p>
        {c.evidences.length === 0 ? <Empty title="Sin evidencias registradas" /> : (
          <div className="space-y-2">
            {c.evidences.map((e) => (
              <div key={e.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{KINDS[e.kind] ?? e.kind}</span>
                  <span className="flex items-center gap-2 text-xs text-slate-500">{e.source_key} · {fmtDateTime(e.observed_at ?? e.created_at)} <EvidenceBadge level={e.evidence_level} /></span>
                </div>
                <div className="mt-1 whitespace-pre-wrap text-slate-700">{e.summary}</div>
                {e.confidence !== null && <div className="text-xs text-slate-500">Confianza: {Math.round(e.confidence * 100)} %</div>}
                {e.data && Object.keys(e.data).length > 0 && (
                  <details className="mt-1 text-xs text-slate-500"><summary className="cursor-pointer">Datos</summary><pre className="mt-1 overflow-x-auto rounded-lg bg-slate-50 p-2">{JSON.stringify(e.data, null, 2)}</pre></details>
                )}
                {e.url && <a className="text-xs text-brand-600 hover:underline" href={e.url} target="_blank" rel="noreferrer">{e.url}</a>}
              </div>
            ))}
          </div>
        )}
      </section>
      {open && <EvidenceModal c={c} onClose={() => setOpen(false)} onDone={() => { setOpen(false); reload(); }} />}
    </div>
  );
}

function EvidenceModal({ c, onClose, onDone }: { c: CaseDetail; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ kind: "visita", summary: "", source_key: "manual", url: "", attachment_id: "", observed_at: "", evidence_level: "indicio", score: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal open onClose={onClose} title="Añadir evidencia">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try {
          await api(`/cases/${c.id}/evidences`, { method: "POST", json: { kind: f.kind, summary: f.summary, source_key: f.source_key, url: f.url || null, attachment_id: f.attachment_id || null, observed_at: f.observed_at ? new Date(f.observed_at).toISOString() : null, evidence_level: f.evidence_level, score: f.kind === "visita" && f.score !== "" ? Number(f.score) : null } });
          onDone();
        } catch (err) { setError(err); } finally { setBusy(false); }
      }}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tipo"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).filter(([k]) => k !== "ia_analisis").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Nivel"><select className="input" value={f.evidence_level} onChange={(e) => setF({ ...f, evidence_level: e.target.value })}>{Object.entries(EVIDENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="Descripción"><textarea className="input" rows={3} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} required minLength={3} /></Field>
        {f.kind === "visita" && <Field label="Intensidad de indicios físicos observados (0-100)" hint="Ventanas tapiadas, vegetación invasiva, buzón desbordado, deterioro…"><input className="input" type="number" min={0} max={100} value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} /></Field>}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Fecha de observación"><input className="input" type="datetime-local" value={f.observed_at} onChange={(e) => setF({ ...f, observed_at: e.target.value })} /></Field>
          <Field label="Fuente"><input className="input" value={f.source_key} onChange={(e) => setF({ ...f, source_key: e.target.value })} /></Field>
        </div>
        <Field label="URL"><input className="input" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        <Field label="Adjunto"><select className="input" value={f.attachment_id} onChange={(e) => setF({ ...f, attachment_id: e.target.value })}><option value="">—</option>{c.attachments.map((a) => <option key={a.id} value={a.id}>{a.filename}</option>)}</select></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}
