"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Building, ChevronRight, Copy, ExternalLink, FilePlus2, Globe2, MapPin, X } from "lucide-react";
import { streetViewUrl } from "@/lib/maps";
import type { LookupResult, Parcel } from "@/lib/types";
import { CONDITION_LABELS, fmtDateTime, fmtInt, fmtM2, useLabel } from "@/lib/format";
import { EvidenceBadge, KV, LevelBadge, Notice, Spinner } from "@/components/ui";
import { can, useUser } from "@/lib/hooks";
import HistoricOrtho from "@/components/HistoricOrtho";

export type LookupState = {
  loading: boolean;
  phase?: string;
  result: LookupResult | null;
  error?: string | null;
  relay?: "idle" | "running" | "ok" | "failed";
  relayError?: string | null;
};

const SOURCE_LABEL: Record<string, string> = {
  local: "Base de datos propia",
  catastro: "Catastro (servidor)",
  catastro_ovc: "Catastro OVC",
  catastro_ovc_relay: "Catastro (consulta desde tu navegador)",
  cartociudad: "CartoCiudad (portal más próximo)",
  catastro_inspire: "Catastro INSPIRE",
  catastro_atom: "Catastro ATOM",
};

const STEP_LABEL: Record<string, string> = { geometria: "Geometría (WFS)", edificios: "Edificios (WFS BU)", datos_no_protegidos: "Datos no protegidos (OVC)" };

export default function ParcelSheet({
  state,
  onClose,
  onCreateCase,
  creating,
  onRetryRelay,
}: {
  state: LookupState;
  onClose: () => void;
  onCreateCase: (p: Parcel) => void;
  creating: boolean;
  onRetryRelay: () => void;
}) {
  const user = useUser();
  const [copied, setCopied] = useState(false);
  const p = state.result?.parcel ?? null;
  const r = state.result;

  return (
    <div className="glass pointer-events-auto flex max-h-full w-[min(94vw,400px)] flex-col overflow-hidden">
      <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 px-4 py-3">
        <div className="min-w-0">
          <div className="label">Parcela catastral</div>
          {p ? (
            <>
              <button
                className="mt-0.5 flex items-center gap-1.5 font-mono text-[15px] font-semibold tracking-tight hover:text-brand-600"
                onClick={() => {
                  navigator.clipboard?.writeText(p.cadastral_ref);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1200);
                }}
                title="Copiar referencia"
              >
                {p.cadastral_ref} <Copy className="h-3.5 w-3.5 text-slate-400" />
                {copied && <span className="text-[11px] font-normal text-emerald-600">copiada</span>}
              </button>
              <div className="truncate text-sm text-slate-600">{p.address ?? "Dirección no disponible"}</div>
              <div className="text-xs text-slate-500">{[p.municipality_name, p.province_name].filter(Boolean).join(" · ")}</div>
            </>
          ) : (
            <div className="mt-1 text-sm text-slate-600">{state.loading ? state.phase ?? "Consultando…" : "Sin resultado"}</div>
          )}
        </div>
        <button className="btn-ghost p-1.5" onClick={onClose} aria-label="Cerrar"><X className="h-4 w-4" /></button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
        {state.loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500"><Spinner /> {state.phase ?? "Consultando fuentes oficiales…"}</div>
        )}
        {state.error && <Notice tone="warn">{state.error}</Notice>}
        {r?.message && !p && <Notice tone="info">{r.message}</Notice>}

        {r?.catastro_unreachable && (
          <Notice tone="warn">
            <div className="flex gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                El servidor no ha podido conectar con el Catastro{r.approximate ? "; el resultado procede del portal más próximo según CartoCiudad (aproximado)" : ""}.
                {state.relay === "running" && <div className="mt-1 flex items-center gap-1.5"><Spinner className="h-3 w-3" /> Consultando el Catastro desde tu navegador…</div>}
                {state.relay === "ok" && <div className="mt-1 font-medium">Datos oficiales obtenidos desde tu navegador.</div>}
                {state.relay === "failed" && (
                  <div className="mt-1">
                    Consulta desde el navegador no disponible{state.relayError ? ` (${state.relayError})` : ""}.{" "}
                    <button className="font-medium underline" onClick={onRetryRelay}>Reintentar</button>
                  </div>
                )}
              </div>
            </div>
          </Notice>
        )}

        {p && (
          <>
            <div className="flex flex-wrap gap-1.5">
              {p.source && <span className="chip bg-slate-100 text-slate-600"><Globe2 className="h-3 w-3" /> {SOURCE_LABEL[p.source] ?? p.source}</span>}
              {p.fetched_at && <span className="chip bg-slate-100 text-slate-500">{fmtDateTime(p.fetched_at)}</span>}
              {p.is_residential === true && <span className="chip bg-emerald-50 text-emerald-700">Residencial</span>}
              {p.is_residential === false && <span className="chip bg-slate-100 text-slate-600">No residencial</span>}
            </div>

            {r?.steps && (
              <div className="rounded-xl bg-slate-50 p-2.5">
                <div className="label mb-1">Consultas realizadas</div>
                {Object.entries(r.steps).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-xs">
                    <span className="text-slate-600">{STEP_LABEL[k] ?? k}</span>
                    <span className={v === "ok" ? "text-emerald-600" : "text-amber-600"}>{v === "ok" ? "correcta" : v.replace("error:", "sin respuesta · ")}</span>
                  </div>
                ))}
              </div>
            )}

            <section>
              <div className="mb-2 flex items-center justify-between">
                <div className="label">Indicios de desuso</div>
                <LevelBadge level={p.abandonment.level} />
              </div>
              <div className="flex items-baseline gap-3">
                <div className="text-3xl font-semibold tabular-nums">{p.abandonment.score ?? "—"}</div>
                <div className="text-xs text-slate-500">
                  /100 · confianza {p.abandonment.confidence !== null ? `${Math.round((p.abandonment.confidence ?? 0) * 100)} %` : "—"}
                </div>
              </div>
              {p.abandonment.factors.length > 0 && (
                <ul className="mt-2 space-y-1.5">
                  {p.abandonment.factors.map((f, i) => (
                    <li key={i} className="rounded-lg border border-slate-100 bg-white px-2.5 py-1.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-700">+{f.points} · {f.code}</span>
                        <EvidenceBadge level={f.evidence_level} />
                      </div>
                      <div className="mt-0.5 text-slate-500">{f.description}</div>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-[11px] leading-snug text-slate-500">
                Índice orientativo calculado solo con datos públicos. No acredita que la vivienda esté en desuso: requiere verificación (visita, imágenes, documentación).
              </p>
            </section>

            <section>
              <div className="label mb-1">Datos públicos (no protegidos)</div>
              <div className="divide-y divide-slate-100">
                <KV k="Superficie parcela" v={fmtM2(p.area_m2)} />
                <KV k="Superficie construida" v={fmtM2(p.built_area_m2)} />
                <KV k="Año de construcción" v={p.year_built ?? "—"} />
                <KV k="Uso principal" v={useLabel(p.land_use)} />
                <KV k="Estado (INSPIRE)" v={p.worst_condition ? CONDITION_LABELS[p.worst_condition] ?? p.worst_condition : "—"} />
                <KV k="Edificios" v={fmtInt(p.n_buildings)} />
                <KV k="Viviendas" v={fmtInt(p.n_dwellings)} />
                <KV k="Plantas (máx.)" v={fmtInt(p.floors_max)} />
                <KV k="Estado de proceso" v={p.process_status} />
              </div>
            </section>

            {p.lon != null && p.lat != null && (
              <section>
                <div className="label mb-1">Evolución en ortofotos (2004-2024)</div>
                <HistoricOrtho lon={p.lon} lat={p.lat} compact />
              </section>
            )}

            {p.buildings.length > 0 && (
              <section>
                <div className="label mb-1">Edificios ({p.buildings.length})</div>
                <div className="space-y-1.5">
                  {p.buildings.map((b) => (
                    <div key={b.inspire_id} className="flex items-center gap-2 rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs">
                      <Building className="h-3.5 w-3.5 text-slate-400" />
                      <span className="flex-1 truncate font-mono text-[11px] text-slate-500">{b.inspire_id.replace("ES.SDGC.BU.", "")}</span>
                      <span>{b.condition ? CONDITION_LABELS[b.condition] ?? b.condition : "—"}</span>
                      <span className="text-slate-500">{b.year_built ?? "—"}</span>
                      <span className="text-slate-500">{fmtM2(b.official_area_m2)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {p.properties.length > 0 && (
              <section>
                <div className="label mb-1">Inmuebles ({p.properties.length})</div>
                <div className="max-h-48 space-y-1 overflow-y-auto">
                  {p.properties.map((u) => (
                    <div key={u.cadastral_ref20} className="rounded-lg border border-slate-100 px-2.5 py-1.5 text-xs">
                      <div className="font-mono text-[11px] text-slate-500">{u.cadastral_ref20}</div>
                      <div className="flex justify-between">
                        <span className="truncate">{(u.use as string) ?? "—"} {u.address ? `· ${u.address}` : ""}</span>
                        <span className="shrink-0 text-slate-500">{fmtM2(u.built_area_m2 as number | null)} {u.year_built ? `· ${u.year_built}` : ""}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>

      {p && (
        <div className="flex flex-wrap gap-2 border-t border-slate-200/70 px-4 py-3">
          {p.case_id ? (
            <Link href={`/expedientes/${p.case_id}`} className="btn-primary flex-1">
              Abrir expediente <ChevronRight className="h-4 w-4" />
            </Link>
          ) : p.is_residential === false ? (
            <div className="flex-1 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">
              Heredai solo gestiona viviendas: el Catastro registra esta parcela con uso no residencial.
            </div>
          ) : (
            <button className="btn-brand flex-1" disabled={creating || !can(user, "agent")} onClick={() => onCreateCase(p)}>
              {creating ? <Spinner className="h-4 w-4 text-white" /> : <FilePlus2 className="h-4 w-4" />} Crear ficha
            </button>
          )}
          {streetViewUrl(p) && (
            <a href={streetViewUrl(p)!} target="_blank" rel="noreferrer" className="btn-outline" title="Abrir Google Street View en una pestaña nueva">
              <MapPin className="h-3.5 w-3.5" /> Street View
            </a>
          )}
          {p.links?.sede_catastro && (
            <a href={p.links.sede_catastro} target="_blank" rel="noreferrer" className="btn-outline" title="Abrir en la Sede Electrónica del Catastro">
              Sede Catastro <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}
    </div>
  );
}
