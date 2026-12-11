"use client";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight, ExternalLink, FileSearch, ListOrdered, Map as MapIcon } from "lucide-react";
import clsx from "clsx";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { Municipality } from "@/lib/types";
import { fmtInt, fmtM2 } from "@/lib/format";
import { Empty, ErrorBox, LevelBadge, Notice, PageHeader, Spinner } from "@/components/ui";
import HistoricOrtho from "@/components/HistoricOrtho";

type Tier = "prioritaria" | "revisar" | "sin_indicios" | "ruina" | "pendiente";
type Item = {
  id: string;
  cadastral_ref: string;
  address: string | null;
  municipality_name: string | null;
  ine_code: string | null;
  lon: number | null;
  lat: number | null;
  year_built: number | null;
  n_dwellings: number | null;
  built_area_m2: number | null;
  floors_max: number | null;
  score: number | null;
  level: string | null;
  confidence: number | null;
  factors: { code: string; points: number; description: string; source: string }[] | null;
  structure: "en_pie" | "deteriorada" | "parcialmente_en_ruina" | "ruina" | "sin_datos";
  tier: Tier;
  case_id: string | null;
  case_code: string | null;
  stage_label: string | null;
  stage_color: string | null;
  nota_status: string | null;
};
type Resp = { counts: Record<Tier, number>; total: number; items: Item[]; min_score: number; nota_simple_eur: number; budget_category: string };
type QueueResult = { tasks_created: number; cases_created: number; already_queued: number; skipped: { rc?: string; reason: string }[]; estimate_eur: number };

const TIERS: { id: Tier; label: string; hint: string }[] = [
  { id: "prioritaria", label: "Prioritarias", hint: "En pie y con índice igual o superior al umbral" },
  { id: "revisar", label: "A revisar", hint: "Indicios bajos: falta evidencia" },
  { id: "pendiente", label: "Pendientes", hint: "Sin datos de edificio suficientes" },
  { id: "sin_indicios", label: "Sin indicios", hint: "Nada apunta a desuso" },
  { id: "ruina", label: "Ruina", hint: "El Catastro la registra caída: apartadas" },
];

const STRUCTURE: Record<Item["structure"], { label: string; cls: string }> = {
  en_pie: { label: "En pie", cls: "bg-slate-100 text-slate-700" },
  deteriorada: { label: "En pie · deteriorada", cls: "bg-brand-50 text-brand-700" },
  parcialmente_en_ruina: { label: "Parte en ruina", cls: "bg-amber-50 text-amber-800" },
  ruina: { label: "Ruina", cls: "bg-red-50 text-red-700" },
  sin_datos: { label: "Sin datos", cls: "bg-slate-100 text-slate-500" },
};

const NOTA: Record<string, string> = { pendiente: "Nota simple pendiente", en_curso: "Nota simple en curso", completada: "Nota simple obtenida" };
const PAGE = 50;
const eur = (n: number) => new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(n);

export default function ClassificationPage() {
  const user = useUser();
  const [tier, setTier] = useState<Tier | "todas">("prioritaria");
  const [municipality, setMunicipality] = useState("");
  const [minScore, setMinScore] = useState(35);
  const [q, setQ] = useState("");
  const [sinNota, setSinNota] = useState(false);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<QueueResult | null>(null);
  const [actionError, setActionError] = useState<unknown>(null);

  const qs = useMemo(() => {
    const p = new URLSearchParams({ tier, min_score: String(minScore), limit: String(PAGE), offset: String(page * PAGE) });
    if (municipality) p.set("municipality", municipality);
    if (q.trim()) p.set("q", q.trim());
    if (sinNota) p.set("sin_nota", "true");
    return p.toString();
  }, [tier, minScore, municipality, q, sinNota, page]);
  const { data, error, loading, reload } = useApi<Resp>(`/classification?${qs}`);
  const zones = useApi<Municipality[]>("/municipalities?active=true&limit=100");

  const selectable = (it: Item) => it.tier !== "ruina" && !it.nota_status;
  const visibleSelectable = data?.items.filter(selectable) ?? [];
  const allOn = visibleSelectable.length > 0 && visibleSelectable.every((it) => sel.has(it.id));
  const unit = data?.nota_simple_eur ?? 0;
  const canQueue = can(user, "analyst");

  function resetPage<T>(fn: (v: T) => void) {
    return (v: T) => { fn(v); setPage(0); };
  }
  function toggle(id: string) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  async function queue() {
    setBusy(true); setActionError(null); setResult(null);
    try {
      const r = await api<QueueResult>("/classification/nota-simple", { method: "POST", json: { parcel_ids: [...sel] } });
      setResult(r); setSel(new Set()); reload();
    } catch (e) {
      setActionError(e);
    } finally {
      setBusy(false);
      // El aviso (resultado o error) se muestra arriba: llevamos la vista hasta él.
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  return (
    <>
      <PageHeader
        title="Clasificación de viviendas"
        subtitle="Todas las viviendas analizadas, ordenadas por índice de desuso. Las que el Catastro registra en ruina se apartan: buscamos casas en desuso que siguen en pie."
      />

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {TIERS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTier(tier === t.id ? "todas" : t.id); setPage(0); }}
            className={clsx("panel p-4 text-left transition", tier === t.id ? "ring-2 ring-principal" : "hover:shadow-md")}
            aria-pressed={tier === t.id}
          >
            <div className="text-sm font-medium text-slate-700">{t.label}</div>
            <div className={clsx("mt-1 text-3xl font-semibold tabular-nums", t.id === "prioritaria" && "text-principal")}>{data ? fmtInt(data.counts[t.id]) : "—"}</div>
            <div className="mt-1 text-xs text-slate-500">{t.id === "prioritaria" ? `En pie · índice ≥ ${minScore}` : t.hint}</div>
          </button>
        ))}
      </div>

      <div className="panel mb-4 flex flex-wrap items-end gap-3 p-3">
        <label className="min-w-40">
          <span className="mb-1 block text-xs font-medium text-slate-600">Zona</span>
          <select className="input" value={municipality} onChange={(e) => resetPage(setMunicipality)(e.target.value)}>
            <option value="">Todas</option>
            {zones.data?.map((z) => <option key={z.ine_code} value={z.ine_code}>{z.name}</option>)}
          </select>
        </label>
        <label className="w-56">
          <span className="mb-1 block text-xs font-medium text-slate-600">Umbral de «prioritaria»: {minScore}/100</span>
          <input type="range" min={15} max={80} step={5} value={minScore} onChange={(e) => resetPage(setMinScore)(+e.target.value)} className="w-full accent-brand-600" />
        </label>
        <label className="min-w-56 flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Buscar</span>
          <input className="input" placeholder="Referencia catastral o dirección" value={q} onChange={(e) => resetPage(setQ)(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" className="accent-brand-600" checked={sinNota} onChange={(e) => resetPage(setSinNota)(e.target.checked)} /> Solo sin nota simple
        </label>
      </div>

      {result && (
        <div className="mb-4">
          <Notice tone="ok">
            {result.tasks_created} nota(s) simple(s) preparada(s){result.cases_created ? `, ${result.cases_created} expediente(s) nuevo(s)` : ""}
            {result.already_queued ? ` · ${result.already_queued} ya estaban en cola` : ""} · coste previsto {eur(result.estimate_eur)} (IVA incl.).
            {result.skipped.length > 0 && ` Omitidas: ${result.skipped.map((s) => `${s.rc ?? ""} (${s.reason})`).join("; ")}.`}{" "}
            <Link href="/tareas" className="font-medium underline">Ver tareas legales</Link>
          </Notice>
        </div>
      )}
      {actionError ? (
        <div className="mb-4">
          <ErrorBox error={actionError} />
          <p className="mt-2 text-sm text-slate-600">Un administrador puede autorizar el presupuesto «consultas_registrales» en <Link href="/costes" className="font-medium underline">Costes</Link>.</p>
        </div>
      ) : null}
      <ErrorBox error={error} />

      {loading && !data && <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>}
      {data && (
        <div className="panel overflow-hidden">
          {data.items.length === 0 ? (
            <Empty icon={<ListOrdered className="h-5 w-5" />} title={tier === "prioritaria" ? "Todavía no hay viviendas prioritarias" : "Sin viviendas con estos filtros"}>
              {tier === "prioritaria"
                ? "Con datos públicos, la señal más fuerte de «en desuso pero en pie» es que el Catastro registre el edificio como deteriorado. Aparecerán aquí a medida que el rastreo avance; también puedes bajar el umbral."
                : "Prueba con otra zona, otro umbral o quita la búsqueda."}
            </Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="w-10 px-3 py-2.5">
                      <input type="checkbox" aria-label="Seleccionar todas las de esta página" className="accent-brand-600" disabled={!canQueue || !visibleSelectable.length} checked={allOn}
                        onChange={() => setSel((s) => { const n = new Set(s); visibleSelectable.forEach((it) => (allOn ? n.delete(it.id) : n.add(it.id))); return n; })} />
                    </th>
                    <th className="py-2.5 font-medium">Vivienda</th>
                    <th className="py-2.5 font-medium">Índice de desuso</th>
                    <th className="py-2.5 font-medium">Estado del edificio</th>
                    <th className="py-2.5 text-right font-medium">Año</th>
                    <th className="py-2.5 text-right font-medium">Viviendas</th>
                    <th className="py-2.5 text-right font-medium">Superficie</th>
                    <th className="px-3 py-2.5 font-medium">Seguimiento</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((it) => {
                    const st = STRUCTURE[it.structure];
                    const expanded = open === it.id;
                    return (
                      <Fragment key={it.id}>
                        <tr className={clsx("table-row cursor-pointer", expanded && "bg-slate-50")} onClick={() => setOpen(expanded ? null : it.id)}>
                          <td className="px-3 py-3" onClick={(e) => e.stopPropagation()}>
                            <input type="checkbox" aria-label={`Seleccionar ${it.cadastral_ref}`} className="accent-brand-600" disabled={!canQueue || !selectable(it)} checked={sel.has(it.id)} onChange={() => toggle(it.id)} />
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-1.5 font-medium">
                              {expanded ? <ChevronDown className="h-3.5 w-3.5 text-slate-400" /> : <ChevronRight className="h-3.5 w-3.5 text-slate-400" />}
                              <span className="font-mono text-[13px]">{it.cadastral_ref}</span>
                            </div>
                            <div className="ml-5 truncate text-xs text-slate-500">{it.address ?? "Dirección pendiente de consultar"} · {it.municipality_name ?? "—"}</div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="flex items-center gap-2">
                              <div className="h-2 w-24 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-principal" style={{ width: `${Math.max(2, it.score ?? 0)}%` }} /></div>
                              <span className="w-8 text-right font-semibold tabular-nums">{it.score === null ? "—" : Math.round(it.score)}</span>
                              <LevelBadge level={it.level} />
                            </div>
                          </td>
                          <td className="py-3 pr-3"><span className={clsx("chip whitespace-nowrap", st.cls)}>{st.label}</span></td>
                          <td className="py-3 text-right tabular-nums">{it.year_built ?? "—"}</td>
                          <td className="py-3 text-right tabular-nums">{it.n_dwellings ?? "—"}</td>
                          <td className="py-3 text-right tabular-nums whitespace-nowrap">{fmtM2(it.built_area_m2)}</td>
                          <td className="px-3 py-3 text-xs">
                            {it.nota_status ? <span className="chip bg-verde/10 text-verde">{NOTA[it.nota_status] ?? `Nota simple: ${it.nota_status}`}</span>
                              : it.case_code ? <span className="text-slate-600">{it.case_code} · {it.stage_label}</span>
                              : <span className="text-slate-400">Sin expediente</span>}
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="border-b border-slate-100 bg-slate-50">
                            <td />
                            <td colSpan={7} className="pb-5 pr-4 pt-1">
                              <Detail it={it} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {data.total > PAGE && (
            <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm text-slate-600">
              <span>{fmtInt(page * PAGE + 1)}–{fmtInt(Math.min(data.total, (page + 1) * PAGE))} de {fmtInt(data.total)}</span>
              <div className="flex gap-2">
                <button className="btn-outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
                <button className="btn-outline" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(page + 1)}>Siguiente</button>
              </div>
            </div>
          )}
        </div>
      )}

      <p className="mt-4 text-xs leading-relaxed text-slate-500">
        Preparar una nota simple no paga ni solicita nada: abre el expediente (si no existe) y crea la tarea para que una persona la pida en la sede de los Registradores
        expresando interés legítimo. Coste orientativo {unit ? eur(unit) : "≈10,91 €"} por finca (IVA incluido); se controla con el presupuesto «consultas_registrales» y se anota
        como gasto al completar la tarea. El índice es orientativo y no es una decisión jurídica.
      </p>

      {sel.size > 0 && (
        <div className="sticky bottom-4 z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-principal px-4 py-3 text-areia shadow-xl">
          <span className="text-sm">
            <b className="font-semibold">{sel.size}</b> seleccionada(s) · coste previsto <b className="font-semibold">{eur(sel.size * unit)}</b> (IVA incl.)
          </span>
          <div className="flex gap-2">
            <button className="btn text-areia hover:bg-areia/10" onClick={() => setSel(new Set())}>Quitar selección</button>
            <button className="btn bg-areia text-principal hover:bg-white" disabled={busy} onClick={queue}>
              {busy ? <Spinner className="h-4 w-4" /> : <FileSearch className="h-4 w-4" />} Preparar nota simple
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function Detail({ it }: { it: Item }) {
  const router = useRouter();
  const [photo, setPhoto] = useState<"loading" | "ok" | "error">("loading");
  // Foto de fachada del Catastro: se pide desde el navegador, una vivienda cada vez (no hay descargas masivas).
  const photoUrl = `https://ovc.catastro.meh.es/OVCServWeb/OVCWcfLibres/OVCFotoFachada.svc/RecuperarFotoFachadaGet?ReferenciaCatastral=${encodeURIComponent(it.cadastral_ref)}`;
  const sede = `https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=${it.cadastral_ref.slice(0, 7)}&rc2=${it.cadastral_ref.slice(7, 14)}`;
  return (
    <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
      <figure className="m-0">
        <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
          {photo === "loading" && <Spinner className="absolute h-5 w-5" />}
          {photo === "error" ? (
            <span className="px-3 text-center text-xs text-slate-500">El Catastro no ha devuelto foto de fachada para esta referencia.</span>
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoUrl} alt={`Fachada de ${it.cadastral_ref} (Catastro)`} className={clsx("h-full w-full object-cover", photo !== "ok" && "opacity-0")}
              onLoad={() => setPhoto("ok")} onError={() => setPhoto("error")} />
          )}
        </div>
        <figcaption className="mt-1 text-[11px] text-slate-500">Foto de fachada: © Dirección General del Catastro</figcaption>
      </figure>
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">Por qué tiene este índice</h3>
        {it.factors && it.factors.length ? (
          <ul className="mt-1.5 space-y-1 text-sm">
            {it.factors.map((f) => (
              <li key={f.code} className="flex gap-2"><span className="w-10 shrink-0 text-right font-semibold tabular-nums">+{Math.round(f.points)}</span><span className="text-slate-700">{f.description}</span></li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-slate-500">Ningún dato público apunta a desuso.</p>
        )}
        <p className="mt-2 text-xs text-slate-500">
          Confianza {it.confidence === null ? "—" : `${Math.round(it.confidence * 100)} %`}. Sin visita ni análisis de imagen, el índice solo usa datos del Catastro (estado del edificio y antigüedad).
          {it.floors_max ? ` Plantas: ${it.floors_max}.` : ""}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {it.case_id && <Link href={`/expedientes/${it.case_id}`} className="btn-outline"><FileSearch className="h-4 w-4" /> Abrir expediente {it.case_code}</Link>}
          {it.lon !== null && it.lat !== null && (
            <button className="btn-outline" onClick={() => {
              let saved = {};
              try { saved = JSON.parse(localStorage.getItem("ii.mapview.v1") ?? "{}"); } catch { /* vista por defecto */ }
              localStorage.setItem("ii.mapview.v1", JSON.stringify({ ...saved, center: [it.lon, it.lat], zoom: 18 }));
              router.push("/");
            }}><MapIcon className="h-4 w-4" /> Ver en el mapa</button>
          )}
          <a href={sede} target="_blank" rel="noreferrer" className="btn-outline"><ExternalLink className="h-4 w-4" /> Sede del Catastro</a>
        </div>
        {it.lon !== null && it.lat !== null && (
          <div className="mt-4 max-w-xl">
            <h3 className="mb-1.5 text-sm font-semibold">Evolución del tejado en ortofotos</h3>
            <HistoricOrtho lon={it.lon} lat={it.lat} />
          </div>
        )}
      </div>
    </div>
  );
}
