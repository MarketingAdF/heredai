"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, FilePlus2, Landmark, Map as MapIcon, RefreshCw, Search, X } from "lucide-react";
import clsx from "clsx";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import { Empty, ErrorBox, Notice, PageHeader, Spinner } from "@/components/ui";

type Match = {
  texto?: string | null;
  rc?: string | null;
  rc_publicada?: string;
  metodo?: "referencia_publicada" | "direccion_publicada" | "ultimo_domicilio";
  rustica?: boolean | null;
  verificar?: boolean;
  address?: string | null;
  lon?: number | null;
  lat?: number | null;
  municipality?: string | null;
  parcel_id?: string;
  is_residential?: boolean | null;
  active_zone?: boolean;
  consulta?: string;
  aviso?: string;
};
type Notice_ = {
  id: string;
  external_id: string;
  pub_date: string;
  kind: "abintestato" | "investigacion" | "herencia_yacente";
  kind_label: string;
  phase: string | null;
  title: string;
  organism: string | null;
  province: string | null;
  province_name: string | null;
  url_html: string;
  url_pdf: string | null;
  data: { causante?: string | null; fallecimiento?: string | null; ultimo_domicilio?: string | null; expediente?: string | null; bienes?: string[] };
  matches: Match[];
  in_active_zone: boolean;
  status: "nuevo" | "revisado" | "expediente" | "descartado";
  case_id: string | null;
  reviewed_by: string | null;
};
type Resp = {
  total: number;
  items: Notice_[];
  counts: Record<string, number>;
  active_zone_count: number;
  kinds: Record<string, string>;
  coverage: { desde: string | null; dias_revisados: number; ultima_revision: string | null };
};

const KIND_STYLE: Record<string, string> = {
  abintestato: "bg-brand-50 text-brand-700 ring-brand-200",
  herencia_yacente: "bg-amber-50 text-amber-800 ring-amber-200",
  investigacion: "bg-slate-100 text-slate-700 ring-slate-200",
};
const KIND_SHORT: Record<string, string> = {
  abintestato: "Herencia sin herederos conocidos",
  herencia_yacente: "Herencia yacente",
  investigacion: "Titular desconocido",
};
const PHASE: Record<string, string> = { incoacion: "Procedimiento iniciado", caducidad: "Procedimiento caducado", resolucion: "Resolución", subasta: "Subasta del Estado (bienes ya heredados)", otro: "Anuncio" };
const fmtDate = (s: string) => new Date(s).toLocaleDateString("es-ES", { day: "2-digit", month: "short", year: "numeric" });
const PAGE = 30;

export default function HerenciasPage() {
  const user = useUser();
  const [kind, setKind] = useState<string>("");
  const [zone, setZone] = useState<"todas" | "activas">("todas");
  const [urbanas, setUrbanas] = useState(true);
  const [status, setStatus] = useState<string>("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);

  const qs = useMemo(() => {
    const p = new URLSearchParams({ zone, limit: String(PAGE), offset: String(page * PAGE) });
    if (kind) p.set("kind", kind);
    if (status) p.set("status", status);
    if (urbanas) p.set("urbanas", "true");
    if (q.trim()) p.set("q", q.trim());
    return p.toString();
  }, [kind, zone, urbanas, status, q, page]);
  const { data, error, loading, reload } = useApi<Resp>(`/notices?${qs}`);
  const reset = <T,>(f: (v: T) => void) => (v: T) => { f(v); setPage(0); };

  async function runNow() {
    setErr(null); setMsg(null);
    try {
      await api("/automations/anuncios_oficiales/run", { method: "POST" });
      setMsg("Búsqueda en el BOE en marcha. La primera vez revisa los últimos 3 años (unos 20-30 minutos); después, solo los días nuevos.");
    } catch (e) { setErr(e); }
  }

  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const cards = [
    { id: "", label: "Todos los anuncios", value: total, hint: "Herencias y bienes sin dueño conocido" },
    { id: "abintestato", label: "Sin herederos conocidos", value: data?.counts.abintestato ?? 0, hint: "Abintestato a favor del Estado" },
    { id: "herencia_yacente", label: "Herencias yacentes", value: data?.counts.herencia_yacente ?? 0, hint: "Herederos desconocidos" },
    { id: "investigacion", label: "Titular desconocido", value: data?.counts.investigacion ?? 0, hint: "Investigación patrimonial" },
  ];

  return (
    <>
      <PageHeader
        title="Herencias y bienes sin dueño (BOE)"
        subtitle="Anuncios oficiales en los que el Estado inicia la herencia de una persona fallecida sin herederos conocidos, o investiga un inmueble cuyo dueño se desconoce. El anuncio se publica precisamente para que quien tenga derecho se presente."
        actions={can(user, "analyst") ? <button className="btn-outline" onClick={runNow}><RefreshCw className="h-4 w-4" /> Buscar ahora</button> : undefined}
      />

      {data && (
        <p className="mb-4 text-sm text-slate-600">
          {data.coverage.desde
            ? <>BOE revisado desde el <b>{fmtDate(data.coverage.desde)}</b> ({data.coverage.dias_revisados} días). Se revisa cada mañana a las 06:50.</>
            : "Todavía no se ha revisado el BOE."}
          {" "}<b>{data.active_zone_count}</b> anuncio(s) en las provincias de tus zonas activas.
        </p>
      )}
      {msg && <div className="mb-4"><Notice tone="ok">{msg}</Notice></div>}
      {err ? <div className="mb-4"><ErrorBox error={err} /></div> : null}

      <div className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map((c) => (
          <button key={c.id || "all"} onClick={() => reset(setKind)(c.id)} aria-pressed={kind === c.id}
            className={clsx("panel p-4 text-left transition", kind === c.id ? "ring-2 ring-principal" : "hover:shadow-md")}>
            <div className="text-sm font-medium text-slate-700">{c.label}</div>
            <div className={clsx("mt-1 text-3xl font-semibold tabular-nums", c.id === "abintestato" && "text-principal")}>{data ? c.value : "—"}</div>
            <div className="mt-1 text-xs text-slate-500">{c.hint}</div>
          </button>
        ))}
      </div>

      <div className="panel mb-4 flex flex-wrap items-end gap-3 p-3">
        <label className="min-w-44">
          <span className="mb-1 block text-xs font-medium text-slate-600">Zona</span>
          <select className="input" value={zone} onChange={(e) => reset(setZone)(e.target.value as "todas" | "activas")}>
            <option value="todas">Toda España</option>
            <option value="activas">Provincias de mis zonas activas</option>
          </select>
        </label>
        <label className="min-w-40">
          <span className="mb-1 block text-xs font-medium text-slate-600">Estado</span>
          <select className="input" value={status} onChange={(e) => reset(setStatus)(e.target.value)}>
            <option value="">Pendientes y revisados</option>
            <option value="nuevo">Sin revisar</option>
            <option value="revisado">Revisados</option>
            <option value="expediente">Con expediente</option>
            <option value="descartado">Descartados</option>
          </select>
        </label>
        <label className="min-w-56 flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Buscar</span>
          <span className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pl-9" placeholder="Causante, calle, municipio o referencia del BOE" value={q} onChange={(e) => reset(setQ)(e.target.value)} />
          </span>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm">
          <input type="checkbox" className="accent-brand-600" checked={urbanas} onChange={(e) => reset(setUrbanas)(e.target.checked)} /> Solo con vivienda urbana localizada
        </label>
      </div>

      <ErrorBox error={error} />
      {loading && !data && <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>}
      {data && data.items.length === 0 && (
        <div className="panel">
          <Empty icon={<Landmark className="h-5 w-5" />} title="Sin anuncios con estos filtros">
            {urbanas ? "Prueba a desmarcar «Solo con vivienda urbana localizada»: muchos anuncios solo incluyen fincas rústicas o direcciones que hay que localizar a mano." : "Cuando el BOE publique anuncios nuevos aparecerán aquí."}
          </Empty>
        </div>
      )}
      <div className="space-y-4">
        {data?.items.map((n) => <NoticeCard key={n.id} n={n} onChange={reload} canEdit={can(user, "analyst")} canCase={can(user, "agent")} />)}
      </div>

      {data && data.total > PAGE && (
        <div className="mt-4 flex items-center justify-between text-sm text-slate-600">
          <span>{page * PAGE + 1}–{Math.min(data.total, (page + 1) * PAGE)} de {data.total}</span>
          <div className="flex gap-2">
            <button className="btn-outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
            <button className="btn-outline" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(page + 1)}>Siguiente</button>
          </div>
        </div>
      )}

      <p className="mt-6 text-xs leading-relaxed text-slate-500">
        Fuente: Boletín Oficial del Estado (datos abiertos, reutilización con cita). Heredai guarda solo lo que el anuncio publica para localizar el inmueble
        (expediente, causante, fallecimiento, último domicilio y bienes) y nunca los números de identificación ni los nombres de otras personas que aparezcan:
        el texto completo se consulta en el BOE. Que el Estado inicie un abintestato no prueba que no haya herederos: el anuncio busca precisamente a quien
        tenga mejor derecho. No se identifica a familiares por apellidos. Los inmuebles localizados por dirección son indicios que hay que verificar con nota simple.
        En Galicia la heredera abintestato es la Comunidad Autónoma; sus resoluciones se publican en el DOG y también en el BOE, por lo que aparecen aquí.
      </p>
    </>
  );
}

function NoticeCard({ n, onChange, canEdit, canCase }: { n: Notice_; onChange: () => void; canEdit: boolean; canCase: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [showAll, setShowAll] = useState(false);
  const d = n.data || {};
  const bienes = d.bienes ?? [];
  const urban = n.matches.filter((m) => !m.rustica);
  const rustic = n.matches.filter((m) => m.rustica).length;

  async function act(key: string, fn: () => Promise<unknown>) {
    setBusy(key); setErr(null);
    try { await fn(); onChange(); } catch (e) { setErr(e); } finally { setBusy(null); }
  }
  const review = (status: "revisado" | "descartado" | "nuevo") => act(status, () => api(`/notices/${n.id}`, { method: "PATCH", json: { status } }));
  const relocate = () => act("locate", () => api(`/notices/${n.id}/locate`, { method: "POST" }));
  async function openCase(i: number) {
    setBusy(`case-${i}`); setErr(null);
    try {
      const r = await api<{ case_id: string }>(`/notices/${n.id}/case`, { method: "POST", json: { match_index: i } });
      router.push(`/expedientes/${r.case_id}`);
    } catch (e) { setErr(e); setBusy(null); }
  }
  function showOnMap(m: Match) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem("ii.mapview.v1") ?? "{}"); } catch { /* vista por defecto */ }
    localStorage.setItem("ii.mapview.v1", JSON.stringify({ ...saved, center: [m.lon, m.lat], zoom: 18 }));
    router.push("/");
  }

  return (
    <article className={clsx("panel overflow-hidden", n.status === "descartado" && "opacity-60")}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={clsx("rounded-full px-2 py-0.5 font-medium ring-1 ring-inset", KIND_STYLE[n.kind])}>{KIND_SHORT[n.kind] ?? n.kind_label}</span>
            <span className={clsx("rounded-full px-2 py-0.5", n.phase === "caducidad" ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-600")}>{PHASE[n.phase ?? "otro"]}</span>
            <span className="text-slate-500">{fmtDate(n.pub_date)}{n.province_name ? ` · ${n.province_name}` : ""}</span>
            {n.in_active_zone && <span className="rounded-full bg-principal px-2 py-0.5 text-areia">En tu zona</span>}
            {n.status !== "nuevo" && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{n.status === "expediente" ? "Con expediente" : n.status === "revisado" ? "Revisado" : "Descartado"}</span>}
          </div>
          <h2 className="mt-1.5 text-[15px] font-semibold leading-snug text-slate-900">
            {d.causante ? <>Causante: {d.causante}</> : n.kind === "investigacion" ? "Inmueble de titularidad desconocida" : "Anuncio de herencia"}
          </h2>
          <p className="mt-0.5 line-clamp-2 text-sm text-slate-600">{n.title}</p>
        </div>
        <a href={n.url_html} target="_blank" rel="noreferrer" className="btn-outline shrink-0"><ExternalLink className="h-4 w-4" /> {n.external_id}</a>
      </header>

      <div className="grid gap-4 px-4 py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 self-start text-sm">
          {d.fallecimiento && <><dt className="text-slate-500">Fallecimiento</dt><dd>{d.fallecimiento}</dd></>}
          {d.ultimo_domicilio && <><dt className="text-slate-500">Último domicilio</dt><dd>{d.ultimo_domicilio}</dd></>}
          {d.expediente && <><dt className="text-slate-500">Expediente</dt><dd className="font-mono text-xs leading-5">{d.expediente}</dd></>}
          {n.organism && <><dt className="text-slate-500">Publica</dt><dd className="text-slate-600">{n.organism}</dd></>}
          {bienes.length > 0 && (
            <>
              <dt className="text-slate-500">Bienes</dt>
              <dd>
                <ul className="list-disc space-y-0.5 pl-4 text-slate-700">
                  {(showAll ? bienes : bienes.slice(0, 4)).map((b, i) => <li key={i}>{b}</li>)}
                </ul>
                {bienes.length > 4 && <button className="mt-1 text-xs font-medium text-principal underline" onClick={() => setShowAll(!showAll)}>{showAll ? "Ver menos" : `Ver los ${bienes.length} bienes`}</button>}
              </dd>
            </>
          )}
        </dl>

        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Inmuebles urbanos localizados</h3>
          {urban.length === 0 && <p className="text-sm text-slate-500">Ninguno{rustic ? ` (${rustic} finca(s) rústica(s), fuera del ámbito de Heredai)` : ""}. El anuncio no publica referencias ni direcciones urbanas que se puedan localizar con certeza.</p>}
          <ul className="space-y-2">
            {n.matches.map((m, i) => m.rustica ? null : (
              <li key={i} className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  {m.rc ? <span className="font-mono text-[13px] font-medium">{m.rc}</span> : <span className="font-medium text-slate-500">Sin localizar</span>}
                  <span className={clsx("rounded-full px-2 py-0.5 text-xs", !m.rc ? "bg-slate-100 text-slate-600" : m.metodo === "referencia_publicada" ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>
                    {!m.rc ? (m.metodo === "ultimo_domicilio" ? "Último domicilio · localizar a mano" : "Localizar a mano")
                      : m.metodo === "referencia_publicada" ? "Referencia publicada en el anuncio" : m.metodo === "ultimo_domicilio" ? "Último domicilio · verificar" : "Localizado por dirección · verificar"}
                  </span>
                  {m.is_residential === false && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">Uso no residencial</span>}
                </div>
                {(m.address || m.texto) && <p className="mt-1 text-slate-700">{m.address ?? m.texto}</p>}
                {m.aviso && <p className="mt-1 text-xs text-amber-800">{m.aviso}</p>}
                {m.rc && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {m.lon != null && m.lat != null && <button className="btn-outline !py-1 text-xs" onClick={() => showOnMap(m)}><MapIcon className="h-3.5 w-3.5" /> Ver en el mapa</button>}
                    <a className="btn-outline !py-1 text-xs" target="_blank" rel="noreferrer" href={`https://www1.sedecatastro.gob.es/CYCBienInmueble/OVCListaBienes.aspx?rc1=${m.rc.slice(0, 7)}&rc2=${m.rc.slice(7, 14)}`}><ExternalLink className="h-3.5 w-3.5" /> Catastro</a>
                    {canCase && m.is_residential !== false && (
                      n.case_id && n.status === "expediente"
                        ? <Link className="btn-outline !py-1 text-xs" href={`/expedientes/${n.case_id}`}>Ver expediente</Link>
                        : <button className="btn-primary !py-1 text-xs" disabled={busy !== null} onClick={() => openCase(i)}>{busy === `case-${i}` ? <Spinner className="h-3.5 w-3.5" /> : <FilePlus2 className="h-3.5 w-3.5" />} Abrir expediente</button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {err ? <div className="px-4 pb-3"><ErrorBox error={err} /></div> : null}
      {canEdit && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/60 px-4 py-2">
          {n.matches.some((m) => m.aviso && /Catastro|Geocodificador/.test(m.aviso)) && (
            <button className="btn text-sm" disabled={busy !== null} onClick={relocate}>{busy === "locate" ? <Spinner className="h-4 w-4" /> : <RefreshCw className="h-4 w-4" />} Reintentar localización</button>
          )}
          {n.status === "nuevo" && <button className="btn text-sm" disabled={busy !== null} onClick={() => review("revisado")}><Check className="h-4 w-4" /> Marcar revisado</button>}
          {n.status !== "descartado" && n.status !== "expediente" && <button className="btn text-sm" disabled={busy !== null} onClick={() => review("descartado")}><X className="h-4 w-4" /> Descartar</button>}
          {n.status === "descartado" && <button className="btn text-sm" disabled={busy !== null} onClick={() => review("nuevo")}>Recuperar</button>}
        </footer>
      )}
    </article>
  );
}
