"use client";
import { useState } from "react";
import { Plus, ShieldCheck, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import { can, useUser } from "@/lib/hooks";
import type { CaseDetail } from "@/lib/types";
import { EVIDENCE_LABELS, fmtDate, SUCCESSION_LABELS } from "@/lib/format";
import { Empty, ErrorBox, EvidenceBadge, Field, Modal, Notice, Spinner } from "@/components/ui";

const OWNERSHIP_SOURCES: Record<string, string> = {
  nota_simple: "Nota simple registral",
  certificacion_registral: "Certificación registral",
  documentacion_aportada: "Documentación aportada por el interesado",
  catastro_datos_protegidos_autorizado: "Catastro – datos protegidos (con autorización)",
};
const PARTY_ROLES: Record<string, string> = {
  titular: "Titular", cotitular: "Cotitular", posible_heredero: "Posible heredero (pendiente de acreditar)", heredero_acreditado: "Heredero acreditado",
  representante: "Representante", abogado: "Abogado", notario: "Notario", administrador: "Administrador", otro: "Otro",
};
const LIFE: Record<string, string> = { vivo: "Vivo", fallecido_acreditado: "Fallecido (acreditado)", indicios_fallecimiento: "Indicios de fallecimiento", desconocido: "Desconocido" };

type PersonForm = { full_name: string; kind: string; tax_id: string; legal_basis: string; source_description: string };
const emptyPerson: PersonForm = { full_name: "", kind: "natural", tax_id: "", legal_basis: "", source_description: "" };

function PersonFields({ v, set }: { v: PersonForm; set: (p: PersonForm) => void }) {
  return (
    <div className="grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-3 md:grid-cols-2">
      <Field label="Nombre completo / razón social"><input className="input" value={v.full_name} onChange={(e) => set({ ...v, full_name: e.target.value })} required minLength={2} /></Field>
      <Field label="Tipo">
        <select className="input" value={v.kind} onChange={(e) => set({ ...v, kind: e.target.value })}><option value="natural">Persona física</option><option value="legal">Persona jurídica</option></select>
      </Field>
      <Field label="NIF (opcional, se cifra)"><input className="input" value={v.tax_id} onChange={(e) => set({ ...v, tax_id: e.target.value })} /></Field>
      <Field label="Origen documental del dato"><input className="input" value={v.source_description} onChange={(e) => set({ ...v, source_description: e.target.value })} required minLength={5} placeholder="Nota simple nº… de fecha…" /></Field>
      <div className="md:col-span-2"><Field label="Base de legitimación (RGPD art. 6)"><input className="input" value={v.legal_basis} onChange={(e) => set({ ...v, legal_basis: e.target.value })} required minLength={10} placeholder="Interés legítimo en la adquisición del inmueble (art. 6.1.f RGPD)" /></Field></div>
    </div>
  );
}

export default function OwnershipTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const analyst = can(user, "analyst");
  const [modal, setModal] = useState<null | "ownership" | "party" | "succession" | { life: string; name: string }>(null);
  const persons = new Map<string, string>();
  c.ownerships.forEach((o) => persons.set(o.person_id, o.person));
  c.parties.forEach((p) => persons.set(p.person.id, p.person.full_name));

  return (
    <div className="space-y-5">
      <Notice tone="info">
        <div className="flex gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            La titularidad solo se registra a partir de fuentes legítimas (nota simple, certificación, documentación aportada o datos protegidos con autorización).
            No se vinculan personas por coincidencias, no se presume fallecimiento por falta de información y no se identifican familiares por apellidos.
          </div>
        </div>
      </Notice>

      <section className="panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Titularidad registral / documental</h3>
          {analyst && <button className="btn-outline" onClick={() => setModal("ownership")}><Plus className="h-4 w-4" /> Añadir titularidad</button>}
        </div>
        {c.ownerships.length === 0 ? (
          <Empty title="Sin titularidad documentada">Solicita una nota simple desde «Tareas legales» y registra aquí el resultado con el documento adjunto.</Empty>
        ) : (
          <div className="divide-y divide-slate-100">
            {c.ownerships.map((o) => (
              <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <div className="font-medium">{o.person} <span className="text-slate-500">· {o.role}{o.share_pct !== null ? ` · ${o.share_pct} %` : ""}</span></div>
                  <div className="text-xs text-slate-500">{OWNERSHIP_SOURCES[o.source_key] ?? o.source_key}{o.source_detail ? ` · ${o.source_detail}` : ""} · consultado {fmtDate(o.consulted_at)}</div>
                  {o.result && <div className="text-xs text-slate-600">{o.result}</div>}
                </div>
                <div className="flex items-center gap-2">
                  <span className={`chip ${o.verification_status === "verificado_documental" ? "bg-emerald-50 text-emerald-700" : o.verification_status === "descartado" ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-700"}`}>
                    {o.verification_status.replace(/_/g, " ")}
                  </span>
                  {o.attachment_id && <span className="chip bg-slate-100 text-slate-600">documento</span>}
                  {analyst && <button className="btn-ghost text-xs" onClick={() => setModal({ life: o.person_id, name: o.person })}>Estado vital</button>}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Intervinientes</h3>
          {analyst && <button className="btn-outline" onClick={() => setModal("party")}><Plus className="h-4 w-4" /> Añadir interviniente</button>}
        </div>
        {c.parties.length === 0 ? (
          <Empty title="Sin intervinientes" />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {c.parties.map((p) => (
              <div key={p.id} className="rounded-xl border border-slate-100 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2"><UserRound className="h-4 w-4 text-slate-400" /><span className="font-medium">{p.person.full_name}</span></div>
                  <EvidenceBadge level={p.evidence_level} />
                </div>
                <div className="mt-1 text-xs text-slate-500">{PARTY_ROLES[p.role] ?? p.role} · {LIFE[p.person.life_status] ?? p.person.life_status}{p.person.has_tax_id ? " · NIF registrado (cifrado)" : ""}</div>
                <div className="mt-1 text-xs text-slate-600">{p.source_note}</div>
                {analyst && <button className="btn-ghost mt-1 px-0 text-xs" onClick={() => setModal({ life: p.person.id, name: p.person.full_name })}>Actualizar estado vital</button>}
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">Situación sucesoria</h3>
          {analyst && <button className="btn-outline" onClick={() => setModal("succession")}><Plus className="h-4 w-4" /> Registrar sucesión</button>}
        </div>
        {c.successions.length === 0 ? (
          <Empty title="Sin situación sucesoria registrada">Solo se registra cuando consta un fallecimiento acreditado o una herencia documentada.</Empty>
        ) : (
          c.successions.map((s) => (
            <div key={s.id} className="mb-2 rounded-xl border border-slate-100 p-3 text-sm">
              <div className="flex items-center justify-between">
                <div className="font-medium">{SUCCESSION_LABELS[s.status] ?? s.status}{s.deceased_person_id && persons.get(s.deceased_person_id) ? ` · causante: ${persons.get(s.deceased_person_id)}` : ""}</div>
                <EvidenceBadge level={s.evidence_level} />
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                <Check ok={s.death_certificate_obtained} label="Certificado de defunción" />
                <Check ok={s.last_will_certificate_obtained} label="Certificado de últimas voluntades" />
                <Check ok={s.heirs_declaration} label="Declaración de herederos / testamento" />
                {s.notary && <span className="chip bg-slate-100 text-slate-600">Notaría: {s.notary}</span>}
              </div>
              {s.notes && <div className="mt-2 text-xs text-slate-600">{s.notes}</div>}
            </div>
          ))
        )}
      </section>

      <OwnershipModal open={modal === "ownership"} c={c} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />
      <PartyModal open={modal === "party"} c={c} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />
      <SuccessionModal open={modal === "succession"} c={c} persons={persons} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />
      {modal && typeof modal === "object" && <LifeModal personId={modal.life} name={modal.name} c={c} onClose={() => setModal(null)} onDone={() => { setModal(null); reload(); }} />}
    </div>
  );
}

function Check({ ok, label }: { ok: boolean; label: string }) {
  return <span className={`chip ${ok ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{ok ? "✓" : "○"} {label}</span>;
}

function useSubmit(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

function personPayload(p: PersonForm) {
  return { full_name: p.full_name, kind: p.kind, tax_id: p.tax_id || null, legal_basis: p.legal_basis, source_description: p.source_description };
}

function AttachmentSelect({ c, value, onChange, label }: { c: CaseDetail; value: string; onChange: (v: string) => void; label: string }) {
  return (
    <Field label={label} hint="Sube antes el documento en «Notas y archivos».">
      <select className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— ninguno —</option>
        {c.attachments.filter((a) => a.kind === "document" || a.kind === "photo").map((a) => <option key={a.id} value={a.id}>{a.filename}{a.caption ? ` · ${a.caption}` : ""}</option>)}
      </select>
    </Field>
  );
}

function OwnershipModal({ open, c, onClose, onDone }: { open: boolean; c: CaseDetail; onClose: () => void; onDone: () => void }) {
  const [person, setPerson] = useState<PersonForm>(emptyPerson);
  const [f, setF] = useState({ role: "titular", share_pct: "", source_key: "nota_simple", source_detail: "", consulted_at: new Date().toISOString().slice(0, 10), result: "", verification_status: "sin_verificar", attachment_id: "", registry_office: "", finca_number: "", idufir_cru: "" });
  const { busy, error, run } = useSubmit(onDone);
  return (
    <Modal open={open} onClose={onClose} title="Registrar titularidad documentada" wide>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => api(`/cases/${c.id}/ownerships`, { method: "POST", json: { person: personPayload(person), role: f.role, share_pct: f.share_pct ? Number(f.share_pct) : null, source_key: f.source_key, source_detail: f.source_detail || null, consulted_at: f.consulted_at, result: f.result || null, verification_status: f.verification_status, attachment_id: f.attachment_id || null, registry_office: f.registry_office || null, finca_number: f.finca_number || null, idufir_cru: f.idufir_cru || null } }));
        }}
      >
        <PersonFields v={person} set={setPerson} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <Field label="Derecho"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="titular">Titular</option><option value="cotitular">Cotitular</option><option value="usufructuario">Usufructuario</option><option value="nudo_propietario">Nudo propietario</option></select></Field>
          <Field label="Cuota (%)"><input className="input" type="number" min={0} max={100} step="0.01" value={f.share_pct} onChange={(e) => setF({ ...f, share_pct: e.target.value })} /></Field>
          <Field label="Fecha de consulta"><input className="input" type="date" value={f.consulted_at} onChange={(e) => setF({ ...f, consulted_at: e.target.value })} required /></Field>
          <Field label="Fuente"><select className="input" value={f.source_key} onChange={(e) => setF({ ...f, source_key: e.target.value })}>{Object.entries(OWNERSHIP_SOURCES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Detalle de la fuente"><input className="input" value={f.source_detail} onChange={(e) => setF({ ...f, source_detail: e.target.value })} /></Field>
          <Field label="Verificación" hint="«Verificado» exige documento adjunto."><select className="input" value={f.verification_status} onChange={(e) => setF({ ...f, verification_status: e.target.value })}><option value="sin_verificar">Sin verificar</option><option value="verificado_documental">Verificado documentalmente</option><option value="descartado">Descartado</option></select></Field>
          <Field label="Registro de la Propiedad"><input className="input" value={f.registry_office} onChange={(e) => setF({ ...f, registry_office: e.target.value })} /></Field>
          <Field label="Nº de finca"><input className="input" value={f.finca_number} onChange={(e) => setF({ ...f, finca_number: e.target.value })} /></Field>
          <Field label="IDUFIR / CRU"><input className="input" value={f.idufir_cru} onChange={(e) => setF({ ...f, idufir_cru: e.target.value })} /></Field>
        </div>
        <Field label="Resultado / observaciones"><textarea className="input" rows={2} value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })} /></Field>
        <AttachmentSelect c={c} value={f.attachment_id} onChange={(v) => setF({ ...f, attachment_id: v })} label="Documento justificativo" />
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}

function PartyModal({ open, c, onClose, onDone }: { open: boolean; c: CaseDetail; onClose: () => void; onDone: () => void }) {
  const [person, setPerson] = useState<PersonForm>(emptyPerson);
  const [f, setF] = useState({ role: "representante", evidence_level: "pendiente", source_note: "", attachment_id: "" });
  const { busy, error, run } = useSubmit(onDone);
  return (
    <Modal open={open} onClose={onClose} title="Añadir interviniente" wide>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/cases/${c.id}/parties`, { method: "POST", json: { person: personPayload(person), role: f.role, evidence_level: f.evidence_level, source_note: f.source_note, attachment_id: f.attachment_id || null } })); }}>
        <PersonFields v={person} set={setPerson} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Rol"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(PARTY_ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Nivel de evidencia"><select className="input" value={f.evidence_level} onChange={(e) => setF({ ...f, evidence_level: e.target.value })}>{Object.entries(EVIDENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="Fundamento documental" hint="Un heredero solo puede marcarse como «acreditado» con testamento o declaración de herederos."><textarea className="input" rows={2} value={f.source_note} onChange={(e) => setF({ ...f, source_note: e.target.value })} required minLength={5} /></Field>
        <AttachmentSelect c={c} value={f.attachment_id} onChange={(v) => setF({ ...f, attachment_id: v })} label="Documento" />
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}

function SuccessionModal({ open, c, persons, onClose, onDone }: { open: boolean; c: CaseDetail; persons: Map<string, string>; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ deceased_person_id: "", status: "sin_verificar", evidence_level: "pendiente", death_certificate_obtained: false, last_will_certificate_obtained: false, heirs_declaration: false, notary: "", notes: "" });
  const { busy, error, run } = useSubmit(onDone);
  return (
    <Modal open={open} onClose={onClose} title="Registrar situación sucesoria">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/cases/${c.id}/successions`, { method: "POST", json: { ...f, deceased_person_id: f.deceased_person_id || null, notary: f.notary || null, notes: f.notes || null } })); }}>
        <Field label="Causante"><select className="input" value={f.deceased_person_id} onChange={(e) => setF({ ...f, deceased_person_id: e.target.value })}><option value="">—</option>{[...persons].map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estado"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(SUCCESSION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Nivel de evidencia"><select className="input" value={f.evidence_level} onChange={(e) => setF({ ...f, evidence_level: e.target.value })}>{Object.entries(EVIDENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        {(["death_certificate_obtained", "last_will_certificate_obtained", "heirs_declaration"] as const).map((k) => (
          <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} /> {{ death_certificate_obtained: "Certificado de defunción obtenido", last_will_certificate_obtained: "Certificado de últimas voluntades obtenido", heirs_declaration: "Testamento / declaración de herederos" }[k]}</label>
        ))}
        <Field label="Notaría"><input className="input" value={f.notary} onChange={(e) => setF({ ...f, notary: e.target.value })} /></Field>
        <Field label="Notas"><textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}

function LifeModal({ personId, name, c, onClose, onDone }: { personId: string; name: string; c: CaseDetail; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ life_status: "desconocido", evidence_level: "pendiente", death_date: "", attachment_id: "", note: "" });
  const { busy, error, run } = useSubmit(onDone);
  return (
    <Modal open onClose={onClose} title={`Estado vital · ${name}`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/persons/${personId}/life-status`, { method: "POST", json: { ...f, death_date: f.death_date || null, attachment_id: f.attachment_id || null } })); }}>
        <Notice tone="warn"><span className="text-xs">La falta de información nunca prueba un fallecimiento. «Fallecido acreditado» requiere certificado de defunción u otro documento oficial adjunto.</span></Notice>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Estado"><select className="input" value={f.life_status} onChange={(e) => setF({ ...f, life_status: e.target.value })}>{Object.entries(LIFE).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Nivel de evidencia"><select className="input" value={f.evidence_level} onChange={(e) => setF({ ...f, evidence_level: e.target.value })}>{Object.entries(EVIDENCE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        </div>
        <Field label="Fecha de defunción (si consta)"><input className="input" type="date" value={f.death_date} onChange={(e) => setF({ ...f, death_date: e.target.value })} /></Field>
        <AttachmentSelect c={c} value={f.attachment_id} onChange={(v) => setF({ ...f, attachment_id: v })} label="Documento" />
        <Field label="Fundamento"><textarea className="input" rows={2} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} required minLength={5} /></Field>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={onClose}>Cancelar</button><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button></div>
      </form>
    </Modal>
  );
}
