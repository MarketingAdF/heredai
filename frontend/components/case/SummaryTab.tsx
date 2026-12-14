"use client";
import { useState } from "react";
import { ExternalLink, MapPin, Save } from "lucide-react";
import { api } from "@/lib/api";
import { googleMapsUrl, streetViewUrl } from "@/lib/maps";
import { can, useUser } from "@/lib/hooks";
import type { CaseDetail } from "@/lib/types";
import { CONDITION_LABELS, fmtDate, fmtInt, fmtM2, OWNER_STATUS_LABELS, SUCCESSION_LABELS, useLabel } from "@/lib/format";
import { ErrorBox, EvidenceBadge, Field, KV, Notice, ScoreBar, Spinner } from "@/components/ui";
import ValuationPanel from "./ValuationPanel";
import TopStar from "./TopStar";

const PRICE_FIELDS: [string, string][] = [
  ["estimated_price", "Precio estimado"],
  ["asking_price", "Precio solicitado"],
  ["offer_price", "Precio ofertado"],
  ["negotiated_price", "Precio negociado"],
  ["rehab_cost", "Coste de rehabilitación"],
  ["potential_value", "Valor potencial"],
  ["acquisition_costs", "Gastos de adquisición"],
];

export default function SummaryTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const editable = can(user, "agent");
  const p = c.parcel;
  const punto = { lat: p?.lat ?? c.lat, lon: p?.lon ?? c.lon };
  const sv = streetViewUrl(punto);
  const gm = googleMapsUrl(punto);
  const [form, setForm] = useState<Record<string, string>>(() => ({
    title: c.title ?? "",
    owner_status: c.owner_status ?? "",
    succession_status: c.succession_status ?? "",
    registry_status: c.registry_status ?? "",
    conservation_state: c.conservation_state ?? "",
    priority: String(c.priority ?? 0),
    next_action: c.next_action ?? "",
    contact_person: c.contact.person ?? "",
    contact_channel: c.contact.channel ?? "",
    contact_status: c.contact.status ?? "",
    last_contact_at: c.contact.last_contact_at ?? "",
    next_followup_at: c.contact.next_followup_at ?? "",
    contact_result: (c.contact.result as string) ?? "",
    ...Object.fromEntries(PRICE_FIELDS.map(([k]) => [k, c.prices[k] !== null && c.prices[k] !== undefined ? String(c.prices[k]) : ""])),
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function save() {
    setBusy(true);
    setError(null);
    const body: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form)) {
      if (PRICE_FIELDS.some(([pk]) => pk === k)) body[k] = v === "" ? null : Number(v);
      else if (k === "priority") body[k] = Number(v) || 0;
      else body[k] = v === "" ? null : v;
    }
    if (!body.title) delete body.title;
    try {
      await api(`/cases/${c.id}`, { method: "PATCH", json: body });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <div className="space-y-5 xl:col-span-2">
        <section className="panel p-5">
          <h3 className="mb-3 font-semibold">Índices</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <ScoreBar label="A · Probabilidad de desuso" value={c.scores.abandonment} color="#ef4444" sub={`Confianza ${c.scores.abandonment_confidence !== null ? Math.round((c.scores.abandonment_confidence ?? 0) * 100) + " %" : "—"}`} />
            <ScoreBar label="B · Complejidad legal" value={c.scores.legal_complexity} color="#8b5cf6" />
            <ScoreBar label="C · Interés comercial" value={c.scores.commercial} color="#10b981" />
            <ScoreBar label="Avance de la investigación" value={c.scores.research} color="#3b82f6" />
          </div>
          {p && p.abandonment.factors.length > 0 && (
            <div className="mt-4 space-y-1.5">
              <div className="label">Factores del índice de desuso</div>
              {p.abandonment.factors.map((f, i) => (
                <div key={i} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                  <span><b>+{f.points}</b> · {f.description}</span>
                  <EvidenceBadge level={f.evidence_level} />
                </div>
              ))}
            </div>
          )}
          {(c.commercial_factors?.length ?? 0) > 0 && (
            <div className="mt-4 space-y-1.5">
              <div className="label flex items-center gap-2">Factores del interés comercial {c.scores.top && <TopStar label />}</div>
              {c.street?.nivel && (
                <p className="text-xs text-slate-600">
                  Calle: {c.street.descripcion}{c.street.calle ? ` (${c.street.calle})` : ""} · {c.street.comercios_100m} comercios y servicios a menos de 100 m{c.street.esquina ? " · hace esquina" : ""}.
                  <span className="text-slate-400"> Datos {c.street.fuente}, {c.street.fecha}.</span>
                </p>
              )}
              {c.commercial_factors!.map((f, i) => (
                <div key={i} className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
                  <span><b className={f.points < 0 ? "text-red-700" : ""}>{f.points > 0 ? "+" : ""}{Math.round(f.points)}</b> · {f.description}</span>
                </div>
              ))}
              {!c.scores.top && <p className="text-[11px] text-slate-500">La estrella de oportunidad top se da con 65 puntos o más. Una vivienda en ruina o en un callejón no puede pasar de 55.</p>}
            </div>
          )}
          <p className="mt-3 text-[11px] text-slate-500">Los índices son orientativos y no constituyen una decisión jurídica. El desuso de una vivienda solo se considera acreditado tras verificación.</p>
        </section>

        <ValuationPanel caseId={c.id} version={c.updated_at} onSaved={reload} />

        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="font-semibold">Datos del expediente</h3>
            {editable && (
              <button className="btn-brand" onClick={save} disabled={busy}>
                {busy ? <Spinner className="h-4 w-4 text-white" /> : <Save className="h-4 w-4" />} {saved ? "Guardado" : "Guardar"}
              </button>
            )}
          </div>
          <ErrorBox error={error} />
          <fieldset disabled={!editable} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label="Título"><input className="input" value={form.title} onChange={set("title")} /></Field>
            <Field label="Prioridad (0-100)"><input className="input" type="number" min={0} max={100} value={form.priority} onChange={set("priority")} /></Field>
            <Field label="Situación de la titularidad" hint="'Fallecido acreditado' exige documento justificativo como evidencia.">
              <select className="input" value={form.owner_status} onChange={set("owner_status")}>
                <option value="">—</option>
                {Object.entries(OWNER_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="Situación sucesoria">
              <select className="input" value={form.succession_status} onChange={set("succession_status")}>
                <option value="">—</option>
                {Object.entries(SUCCESSION_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="Situación registral"><input className="input" value={form.registry_status} onChange={set("registry_status")} placeholder="p. ej. nota simple solicitada" /></Field>
            <Field label="Estado de conservación (observado)"><input className="input" value={form.conservation_state} onChange={set("conservation_state")} /></Field>
            <div className="md:col-span-2"><Field label="Próxima acción"><input className="input" value={form.next_action} onChange={set("next_action")} /></Field></div>
          </fieldset>
          <h4 className="mb-2 mt-5 text-sm font-semibold">Datos comerciales</h4>
          <fieldset disabled={!editable} className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {PRICE_FIELDS.map(([k, l]) => (
              <Field key={k} label={`${l} (€)`}><input className="input tabular-nums" type="number" min={0} step="0.01" value={form[k]} onChange={set(k)} /></Field>
            ))}
          </fieldset>
          <h4 className="mb-2 mt-5 text-sm font-semibold">Contacto</h4>
          <fieldset disabled={!editable} className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="Persona de contacto"><input className="input" value={form.contact_person} onChange={set("contact_person")} /></Field>
            <Field label="Canal"><input className="input" value={form.contact_channel} onChange={set("contact_channel")} placeholder="carta, representante, despacho…" /></Field>
            <Field label="Estado del contacto"><input className="input" value={form.contact_status} onChange={set("contact_status")} /></Field>
            <Field label="Último contacto"><input className="input" type="date" value={form.last_contact_at} onChange={set("last_contact_at")} /></Field>
            <Field label="Próximo seguimiento"><input className="input" type="date" value={form.next_followup_at} onChange={set("next_followup_at")} /></Field>
            <Field label="Resultado"><input className="input" value={form.contact_result} onChange={set("contact_result")} /></Field>
          </fieldset>
          <Notice tone="info">
            <span className="text-xs">Las comunicaciones se realizan siempre por personas y por canales legítimos. La plataforma no envía comunicaciones automáticas.</span>
          </Notice>
        </section>
      </div>

      <div className="space-y-5">
        <section className="panel p-5">
          <h3 className="mb-2 font-semibold">Datos catastrales públicos</h3>
          {p ? (
            <div className="divide-y divide-slate-100">
              <KV k="Referencia" v={<span className="font-mono">{p.cadastral_ref}</span>} />
              <KV k="Dirección" v={p.address} />
              <KV k="Código postal" v={p.postal_code} />
              <KV k="Superficie parcela" v={fmtM2(p.area_m2)} />
              <KV k="Superficie construida" v={fmtM2(p.built_area_m2)} />
              <KV k="Año construcción" v={p.year_built} />
              <KV k="Uso" v={useLabel(p.land_use)} />
              <KV k="Estado INSPIRE" v={p.worst_condition ? CONDITION_LABELS[p.worst_condition] ?? p.worst_condition : "—"} />
              <KV k="Edificios / viviendas" v={`${fmtInt(p.n_buildings)} / ${fmtInt(p.n_dwellings)}`} />
              <KV k="Fuente" v={p.source} />
              <KV k="Consultado" v={fmtDate(p.fetched_at)} />
            </div>
          ) : (
            <div className="text-sm text-slate-500">Sin parcela vinculada.</div>
          )}
          {sv && (
            <a className="btn-primary mt-3 w-full" href={sv} target="_blank" rel="noreferrer" title="Abre Google Maps en una pestaña nueva">
              <MapPin className="h-4 w-4" /> Ver la fachada en Street View <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <div className="mt-2 grid grid-cols-2 gap-2">
            {gm && <a className="btn-outline" href={gm} target="_blank" rel="noreferrer">Google Maps <ExternalLink className="h-3.5 w-3.5" /></a>}
            {p?.links?.sede_catastro && <a className={gm ? "btn-outline" : "btn-outline col-span-2"} href={p.links.sede_catastro} target="_blank" rel="noreferrer">Sede Catastro <ExternalLink className="h-3.5 w-3.5" /></a>}
          </div>
          {sv && <p className="mt-2 text-[11px] text-slate-500">Street View muestra la imagen de Google más cercana; puede tener años y no acredita por sí sola el desuso.</p>}
        </section>
        {p && p.properties.length > 0 && (
          <section className="panel p-5">
            <h3 className="mb-2 font-semibold">Inmuebles ({p.properties.length})</h3>
            <div className="max-h-72 space-y-1.5 overflow-y-auto">
              {p.properties.map((u) => (
                <div key={u.cadastral_ref20} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <div className="font-mono text-slate-500">{u.cadastral_ref20}</div>
                  <div>{(u.use as string) ?? "—"} · {fmtM2(u.built_area_m2 as number | null)} {u.year_built ? `· ${u.year_built}` : ""}</div>
                  {u.address && <div className="text-slate-500">{u.address}</div>}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
