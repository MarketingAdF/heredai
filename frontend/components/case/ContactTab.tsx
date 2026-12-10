"use client";
import { useState } from "react";
import { ExternalLink, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { can, useUser } from "@/lib/hooks";
import type { CaseDetail } from "@/lib/types";
import { fmtDate, LEAD_STATUS_LABELS } from "@/lib/format";
import { Empty, ErrorBox, Field, Modal, Notice, Spinner } from "@/components/ui";

const CHANNELS: Record<string, string> = { profesional: "Canal profesional", representante: "Representante legal", notificacion: "Notificación formal", publicado: "Dato publicado por el interesado", otro: "Otro" };
const LEAD_TONE: Record<string, string> = { identidad_confirmada: "bg-emerald-50 text-emerald-700", coincidencia_probable: "bg-sky-50 text-sky-700", no_confirmada: "bg-amber-50 text-amber-700", descartado: "bg-slate-100 text-slate-500" };

export default function ContactTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const [add, setAdd] = useState(false);
  const [research, setResearch] = useState(false);
  const persons = new Map<string, string>();
  c.ownerships.forEach((o) => persons.set(o.person_id, o.person));
  c.parties.forEach((p) => persons.set(p.person.id, p.person.full_name));

  async function validate(id: string, validation_status: string) {
    await api(`/contact-leads/${id}`, { method: "PATCH", json: { validation_status } });
    reload();
  }

  return (
    <div className="space-y-5">
      <Notice tone="info">
        Solo fuentes legítimas y canales profesionales o publicados por el propio interesado. Sin bases filtradas, perfiles privados ni doxxing.
        Cada resultado se clasifica (confirmado, probable, no confirmado, descartado) y conserva fuente, fecha y motivo de la coincidencia.
      </Notice>
      <section className="panel p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Vías de contacto</h3>
          <div className="flex gap-2">
            {can(user, "analyst") && <button className="btn-outline" onClick={() => setResearch(true)} disabled={persons.size === 0} title={persons.size === 0 ? "Requiere una persona vinculada documentalmente" : ""}><Search className="h-4 w-4" /> Investigación web</button>}
            {can(user, "agent") && <button className="btn-outline" onClick={() => setAdd(true)}><Plus className="h-4 w-4" /> Añadir manualmente</button>}
          </div>
        </div>
        {c.contact_leads.length === 0 ? (
          <Empty title="Sin vías de contacto registradas" />
        ) : (
          <div className="divide-y divide-slate-100">
            {c.contact_leads.map((l) => (
              <div key={l.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0 max-w-2xl">
                  <div className="font-medium">{l.related_name} {l.channel && <span className="text-xs font-normal text-slate-500">· {CHANNELS[l.channel] ?? l.channel}</span>}</div>
                  {l.value && <div className="text-slate-700">{l.value}</div>}
                  <div className="text-xs text-slate-500">Motivo: {l.match_reason}</div>
                  <div className="text-xs text-slate-400">{l.source_key} · {fmtDate(l.consulted_at)}{l.confidence !== null ? ` · confianza ${Math.round(l.confidence * 100)} %` : ""}</div>
                  {l.url && <a className="inline-flex items-center gap-1 text-xs text-brand-600 hover:underline" href={l.url} target="_blank" rel="noreferrer">{l.url.slice(0, 80)} <ExternalLink className="h-3 w-3" /></a>}
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  <span className={`chip ${LEAD_TONE[l.validation_status] ?? ""}`}>{LEAD_STATUS_LABELS[l.validation_status] ?? l.validation_status}</span>
                  {can(user, "agent") && (
                    <select className="input h-8 w-44 py-1 text-xs" value={l.validation_status} onChange={(e) => validate(l.id, e.target.value)}>
                      {Object.entries(LEAD_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      {add && <LeadModal c={c} persons={persons} onClose={() => setAdd(false)} onDone={() => { setAdd(false); reload(); }} />}
      {research && <ResearchModal c={c} persons={persons} onClose={() => setResearch(false)} onDone={() => { setResearch(false); reload(); }} />}
    </div>
  );
}

function LeadModal({ c, persons, onClose, onDone }: { c: CaseDetail; persons: Map<string, string>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ person_id: "", related_name: "", url: "", match_reason: "", channel: "profesional", value: "", validation_status: "no_confirmada", legal_basis: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal open onClose={onClose} title="Añadir vía de contacto">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await api(`/cases/${c.id}/contact-leads`, { method: "POST", json: { ...f, person_id: f.person_id || null, url: f.url || null, value: f.value || null } }); onDone(); } catch (err) { setError(err); } finally { setBusy(false); }
      }}>
        <Field label="Persona vinculada"><select className="input" value={f.person_id} onChange={(e) => setF({ ...f, person_id: e.target.value, related_name: persons.get(e.target.value) ?? f.related_name })}><option value="">—</option>{[...persons].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Field>
        <Field label="Nombre relacionado"><input className="input" value={f.related_name} onChange={(e) => setF({ ...f, related_name: e.target.value })} required /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Canal"><select className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{Object.entries(CHANNELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Clasificación"><select className="input" value={f.validation_status} onChange={(e) => setF({ ...f, validation_status: e.target.value })}>{Object.entries(LEAD_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="Dato de contacto (profesional o publicado)"><input className="input" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></Field>
        <Field label="URL de la fuente"><input className="input" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
        <Field label="Motivo de la coincidencia"><input className="input" value={f.match_reason} onChange={(e) => setF({ ...f, match_reason: e.target.value })} required minLength={5} /></Field>
        <Field label="Base de legitimación"><input className="input" value={f.legal_basis} onChange={(e) => setF({ ...f, legal_basis: e.target.value })} required minLength={10} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}

function ResearchModal({ c, persons, onClose, onDone }: { c: CaseDetail; persons: Map<string, string>; onClose: () => void; onDone: () => void }) {
  const [person_id, setPerson] = useState([...persons.keys()][0] ?? "");
  const [legal_basis, setBasis] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <Modal open onClose={onClose} title="Investigación web contextual">
      <form className="space-y-3" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await api(`/cases/${c.id}/web-research`, { method: "POST", json: { person_id, legal_basis } }); onDone(); } catch (err) { setError(err); } finally { setBusy(false); }
      }}>
        <Notice tone="warn"><span className="text-xs">Busca canales profesionales o publicados (Brave Search API). Excluye redes sociales personales y buscadores de personas. Los resultados entran como «no confirmados» y requieren validación humana. Genera coste según el plan de la API.</span></Notice>
        <Field label="Persona (vinculada documentalmente)"><select className="input" value={person_id} onChange={(e) => setPerson(e.target.value)}>{[...persons].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Field>
        <Field label="Base de legitimación y finalidad"><textarea className="input" rows={3} value={legal_basis} onChange={(e) => setBasis(e.target.value)} required minLength={20} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy || !person_id}>{busy && <Spinner className="h-4 w-4 text-white" />} Buscar</button></div>
      </form>
    </Modal>
  );
}
