"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, Download, Play, Plus, Power, RefreshCw, Target } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { Municipality } from "@/lib/types";
import { fmtDateTime, fmtInt, fmtNum, REGIME_LABELS } from "@/lib/format";
import { CELL_COLORS, COVERAGE_COLORS, COVERAGE_LABELS } from "@/lib/overlays";
import { Empty, ErrorBox, Field, Modal, Notice, PageHeader, Spinner } from "@/components/ui";

type Status = {
  municipalities: (Municipality & { recent_errors: { ring: number; sector: number; error: string; attempts: number }[] })[];
  schedule: { enabled: boolean; cron: string; next_run_at: string | null; last_run_at: string | null; config: Record<string, unknown> } | null;
};
type Cell = { id: string; ring: number; sector: number; order_index: number; priority_override: number | null; status: string; parcels_found: number; candidates: number; last_error: string | null; processed_at: string | null };

const CELL_LABELS: Record<string, string> = { pending: "Pendiente", processing: "Procesando", done: "Procesada", error: "Error", skipped: "Omitida" };

export default function CrawlPage() {
  const user = useUser();
  const { data, error, reload, loading } = useApi<Status>("/crawler/status");
  const [sel, setSel] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "warn"; text: string } | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  useEffect(() => {
    const ine = new URLSearchParams(window.location.search).get("ine");
    if (ine) setSel(ine);
  }, []);
  useEffect(() => {
    if (!sel && data?.municipalities.length) setSel(data.municipalities[0].ine_code);
  }, [data, sel]);

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: "ok", text: ok });
      reload();
    } catch (e) {
      setMsg({ tone: "warn", text: e instanceof Error ? e.message : String(e) });
    }
  }

  const current = data?.municipalities.find((m) => m.ine_code === sel) ?? null;

  return (
    <>
      <PageHeader
        title="Rastreo territorial"
        subtitle="Exploración progresiva desde el centro urbano en anillos y sectores. Guarda el avance, no reprocesa lo completado y continúa al día siguiente."
        actions={
          <>
            <button className="btn-outline" onClick={reload}><RefreshCw className="h-4 w-4" /> Actualizar</button>
            {can(user, "analyst") && <button className="btn-brand" onClick={() => setAddOpen(true)}><Plus className="h-4 w-4" /> Activar municipio</button>}
          </>
        }
      />
      {data?.schedule && (
        <div className="panel mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 p-4 text-sm">
          <span className="flex items-center gap-2 font-medium"><CalendarClock className="h-4 w-4 text-slate-400" /> Programación diaria</span>
          <span className={`chip ${data.schedule.enabled ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{data.schedule.enabled ? "Activa" : "Desactivada"}</span>
          <span className="font-mono text-xs text-slate-600">{data.schedule.cron} (Europe/Madrid)</span>
          <span className="text-slate-500">Última: {fmtDateTime(data.schedule.last_run_at)}</span>
          <span className="text-slate-500">Próxima: {fmtDateTime(data.schedule.next_run_at)}</span>
          <span className="text-slate-500">Límite: {String(data.schedule.config?.max_cells_per_municipality ?? "—")} celdas/municipio/día</span>
          <Link href="/automatizaciones" className="ml-auto text-brand-600 hover:underline">Configurar</Link>
        </div>
      )}
      {msg && <div className="mb-4"><Notice tone={msg.tone}>{msg.text}</Notice></div>}
      <ErrorBox error={error} />
      {loading && !data && <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>}
      {data && data.municipalities.length === 0 && <div className="panel"><Empty title="No hay municipios activos">Activa un municipio para comenzar el rastreo.</Empty></div>}

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {data?.municipalities.map((m) => {
          const s = m.stats;
          const pct = s.cells_total ? ((s.cells_done ?? 0) / s.cells_total) * 100 : 0;
          return (
            <button key={m.ine_code} onClick={() => setSel(m.ine_code)} className={`panel p-5 text-left transition ${sel === m.ine_code ? "ring-2 ring-brand-500" : "hover:shadow-md"}`}>
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-lg font-semibold">{m.name}</div>
                  <div className="text-xs text-slate-500">{m.province_name} · {m.ccaa_name} · INE {m.ine_code} · {REGIME_LABELS[m.cadastre_regime] ?? m.cadastre_regime}</div>
                </div>
                <span className="chip" style={{ background: `${COVERAGE_COLORS[m.coverage_status] ?? "#94a3b8"}33`, color: "#0f172a" }}>{COVERAGE_LABELS[m.coverage_status] ?? m.coverage_status}</span>
              </div>
              <div className="mt-4 flex items-end justify-between">
                <div className="text-3xl font-semibold tabular-nums">{fmtNum(s.area_pct ?? 0, 1)}<span className="text-base text-slate-400"> %</span></div>
                <div className="text-right text-xs text-slate-500">{fmtInt(s.cells_done)} / {fmtInt(s.cells_total)} sectores · ETA {s.eta_hours != null ? `${fmtNum(s.eta_hours, 1)} h` : "—"}</div>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} /></div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center text-xs">
                {[["Procesadas", s.parcels_processed], ["Pendientes", s.parcels_pending], ["Descartadas", s.parcels_discarded], ["Errores", (s.cells_error ?? 0) + (s.parcels_error ?? 0)]].map(([l, v]) => (
                  <div key={l as string} className="rounded-lg bg-slate-50 py-1.5"><div className="font-semibold tabular-nums">{fmtInt(v as number)}</div><div className="text-[10px] text-slate-500">{l}</div></div>
                ))}
              </div>
              <div className="mt-2 text-[11px] text-slate-500">
                Último proceso: {fmtDateTime(m.last_run_at)} · Siguiente: {s.next_cell ? `anillo ${s.next_cell.ring}, sector ${s.next_cell.sector}` : "—"}
              </div>
            </button>
          );
        })}
      </div>

      {current && <MunicipalityDetail m={current} onAct={act} onReload={reload} />}
      <ActivateModal open={addOpen} onClose={() => setAddOpen(false)} onDone={(ine) => { setAddOpen(false); setSel(ine); reload(); }} />
    </>
  );
}

function MunicipalityDetail({ m, onAct, onReload }: { m: Status["municipalities"][number]; onAct: (fn: () => Promise<unknown>, ok: string) => void; onReload: () => void }) {
  const user = useUser();
  const analyst = can(user, "analyst");
  const [filter, setFilter] = useState("");
  const cells = useApi<Cell[]>(`/crawler/${m.ine_code}/cells${filter ? `?status=${filter}` : ""}`, [m.stats.cells_done]);
  const [maxCells, setMaxCells] = useState(5);
  const [prio, setPrio] = useState({ priority: "10", ring_from: "", ring_to: "", sectors: "" });

  const rings = useMemo(() => {
    const r: Record<number, { total: number; done: number; error: number }> = {};
    cells.data?.forEach((c) => {
      r[c.ring] ??= { total: 0, done: 0, error: 0 };
      r[c.ring].total++;
      if (c.status === "done") r[c.ring].done++;
      if (c.status === "error") r[c.ring].error++;
    });
    return r;
  }, [cells.data]);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <section className="panel space-y-4 p-5">
        <h3 className="font-semibold">{m.name} · acciones</h3>
        {analyst ? (
          <>
            <div className="flex flex-wrap gap-2">
              <button className="btn-outline" onClick={() => onAct(() => api(`/crawler/${m.ine_code}/plan`, { method: "POST" }), "Plan de exploración generado.")} disabled={!!m.stats.cells_total}>
                <Target className="h-4 w-4" /> Planificar
              </button>
              <button className="btn-outline" onClick={() => onAct(() => api(`/crawler/${m.ine_code}/import-atom`, { method: "POST" }), "Importación ATOM encolada. Ver Automatizaciones → historial.")}>
                <Download className="h-4 w-4" /> Importar ATOM
              </button>
              <button className="btn-outline" onClick={() => onAct(() => api(`/municipalities/${m.ine_code}`, { method: "PATCH", json: { research_active: false } }), `${m.name} desactivado.`)}>
                <Power className="h-4 w-4" /> Desactivar
              </button>
            </div>
            <div className="flex items-end gap-2">
              <Field label="Sectores a procesar ahora"><input className="input w-28" type="number" min={1} max={200} value={maxCells} onChange={(e) => setMaxCells(+e.target.value)} /></Field>
              <button className="btn-brand" disabled={!m.stats.cells_total} onClick={() => onAct(() => api(`/crawler/${m.ine_code}/run?max_cells=${maxCells}`, { method: "POST" }), "Rastreo encolado en la cola «crawl».")}>
                <Play className="h-4 w-4" /> Ejecutar ahora
              </button>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="label mb-2">Cambiar prioridad</div>
              <div className="grid grid-cols-2 gap-2">
                <Field label="Prioridad"><input className="input" type="number" value={prio.priority} onChange={(e) => setPrio({ ...prio, priority: e.target.value })} /></Field>
                <Field label="Sectores (ej. 0,1,2)"><input className="input" value={prio.sectors} onChange={(e) => setPrio({ ...prio, sectors: e.target.value })} /></Field>
                <Field label="Anillo desde"><input className="input" type="number" value={prio.ring_from} onChange={(e) => setPrio({ ...prio, ring_from: e.target.value })} /></Field>
                <Field label="Anillo hasta"><input className="input" type="number" value={prio.ring_to} onChange={(e) => setPrio({ ...prio, ring_to: e.target.value })} /></Field>
              </div>
              <button className="btn-outline mt-2 w-full" onClick={() => onAct(() => api(`/crawler/${m.ine_code}/priority`, { method: "POST", json: {
                priority: prio.priority === "" ? null : Number(prio.priority),
                ring_from: prio.ring_from === "" ? null : Number(prio.ring_from),
                ring_to: prio.ring_to === "" ? null : Number(prio.ring_to),
                sectors: prio.sectors.trim() ? prio.sectors.split(",").map((x) => Number(x.trim())).filter((x) => !Number.isNaN(x)) : null,
              } }), "Prioridad aplicada.")}>Aplicar prioridad</button>
              <p className="mt-1 text-[11px] text-slate-500">Las celdas con mayor prioridad se procesan antes. Deja la prioridad vacía para restablecer el orden por anillos.</p>
            </div>
            <MunicipalitySettings m={m} onAct={onAct} />
          </>
        ) : <p className="text-sm text-slate-500">Solo analistas y administradores pueden modificar el rastreo.</p>}
        {m.recent_errors.length > 0 && (
          <div>
            <div className="label mb-1 flex items-center gap-1 text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> Errores recientes</div>
            {m.recent_errors.map((e, i) => <div key={i} className="mb-1 rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-900">Anillo {e.ring}, sector {e.sector} · {e.attempts} intentos · {e.error}</div>)}
          </div>
        )}
      </section>
      <section className="panel p-5 xl:col-span-2">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">Anillos ({Object.keys(rings).length})</h3>
          <select className="input w-44" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">Todas las celdas</option>
            {Object.entries(CELL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        {cells.loading && !cells.data ? <div className="flex justify-center py-6"><Spinner /></div> : !cells.data?.length ? <Empty title="Sin plan de exploración">Pulsa «Planificar» para dividir el término en anillos y sectores.</Empty> : (
          <>
            <div className="mb-4 grid grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))] gap-1">
              {Object.entries(rings).map(([r, v]) => (
                <div key={r} className="rounded-md border border-slate-100 p-1 text-center" title={`Anillo ${r}: ${v.done}/${v.total} procesadas, ${v.error} con error`}>
                  <div className="text-[10px] text-slate-500">A{r}</div>
                  <div className="mx-auto mt-0.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${(v.done / v.total) * 100}%` }} /></div>
                  <div className="text-[10px] tabular-nums">{v.done}/{v.total}</div>
                </div>
              ))}
            </div>
            <div className="max-h-[28rem] overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-white text-left text-[10px] uppercase tracking-wide text-slate-500 [&_th]:px-2"><tr><th className="py-1.5">Orden</th><th>Anillo</th><th>Sector</th><th>Prioridad</th><th>Estado</th><th className="text-right">Parcelas</th><th className="text-right">Candidatas</th><th>Procesada</th><th /></tr></thead>
                <tbody>
                  {cells.data.slice(0, 400).map((c) => (
                    <tr key={c.id} className="table-row [&_td]:px-2">
                      <td className="py-1 tabular-nums">{c.order_index}</td><td>{c.ring}</td><td>{c.sector}</td><td>{c.priority_override ?? "—"}</td>
                      <td><span className="chip" style={{ background: `${CELL_COLORS[c.status] ?? "#94a3b8"}33`, color: "#0f172a" }}>{CELL_LABELS[c.status] ?? c.status}</span>{c.last_error && <div className="max-w-60 truncate text-[10px] text-amber-700" title={c.last_error}>{c.last_error}</div>}</td>
                      <td className="text-right tabular-nums">{c.parcels_found}</td><td className="text-right tabular-nums">{c.candidates}</td><td>{fmtDateTime(c.processed_at)}</td>
                      <td>{analyst && c.status === "error" && <button className="text-brand-600 hover:underline" onClick={async () => { await api(`/crawler/${m.ine_code}/cells/${c.id}/reset`, { method: "POST" }); cells.reload(); onReload(); }}>Reintentar</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {cells.data.length > 400 && <p className="mt-2 text-center text-xs text-slate-500">Mostrando 400 de {cells.data.length} celdas. Filtra por estado para acotar.</p>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

function MunicipalitySettings({ m, onAct }: { m: Municipality; onAct: (fn: () => Promise<unknown>, ok: string) => void }) {
  const [f, setF] = useState({ priority: String(m.priority), ring_width_m: String(m.ring_width_m), sectors_per_ring: String(m.sectors_per_ring), lon: m.center?.[0]?.toFixed(6) ?? "", lat: m.center?.[1]?.toFixed(6) ?? "" });
  return (
    <details className="rounded-xl bg-slate-50 p-3">
      <summary className="label cursor-pointer">Parámetros del municipio</summary>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Field label="Prioridad global"><input className="input" type="number" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })} /></Field>
        <Field label="Ancho de anillo (m)"><input className="input" type="number" min={100} max={2000} value={f.ring_width_m} onChange={(e) => setF({ ...f, ring_width_m: e.target.value })} /></Field>
        <Field label="Sectores mínimos"><input className="input" type="number" min={4} max={64} value={f.sectors_per_ring} onChange={(e) => setF({ ...f, sectors_per_ring: e.target.value })} /></Field>
        <div />
        <Field label="Centro: longitud"><input className="input" value={f.lon} onChange={(e) => setF({ ...f, lon: e.target.value })} /></Field>
        <Field label="Centro: latitud"><input className="input" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} /></Field>
      </div>
      <p className="mt-1 text-[11px] text-slate-500">Origen del centro: {m.center_source ?? "—"}. Cambiar anillos o centro requiere replanificar (solo si no hay celdas procesadas).</p>
      <button className="btn-outline mt-2 w-full" onClick={() => onAct(() => api(`/municipalities/${m.ine_code}`, { method: "PATCH", json: { priority: Number(f.priority), ring_width_m: Number(f.ring_width_m), sectors_per_ring: Number(f.sectors_per_ring), center_lon: f.lon ? Number(f.lon) : null, center_lat: f.lat ? Number(f.lat) : null } }), "Parámetros guardados.")}>Guardar parámetros</button>
    </details>
  );
}

function ActivateModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (ine: string) => void }) {
  const [q, setQ] = useState("");
  const res = useApi<Municipality[]>(q.trim().length >= 2 ? `/municipalities?q=${encodeURIComponent(q.trim())}&limit=20` : null);
  const [error, setError] = useState<unknown>(null);
  async function activate(m: Municipality) {
    setError(null);
    try {
      await api(`/municipalities/${m.ine_code}`, { method: "PATCH", json: { research_active: true } });
      await api(`/crawler/${m.ine_code}/plan`, { method: "POST" }).catch(() => undefined);
      onDone(m.ine_code);
    } catch (e) {
      setError(e);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title="Activar municipio para investigación">
      <p className="mb-3 text-sm text-slate-500">Cualquier municipio con límites cargados puede activarse sin reconstruir el sistema. Se genera su plan de anillos y sectores.</p>
      <input className="input mb-3" placeholder="Nombre del municipio…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
      <ErrorBox error={error} />
      <div className="max-h-80 space-y-1 overflow-y-auto">
        {res.data?.map((m) => (
          <div key={m.ine_code} className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-slate-50">
            <div><div className="text-sm font-medium">{m.name}</div><div className="text-xs text-slate-500">{m.province_name} · {m.ccaa_name} · {COVERAGE_LABELS[m.coverage_status] ?? m.coverage_status}</div></div>
            {m.research_active ? <span className="chip bg-brand-50 text-brand-700">Activo</span> : m.cadastre_regime !== "comun" ? <span className="chip bg-amber-50 text-amber-800" title="El conector de catastros forales está pendiente">Foral</span> : <button className="btn-outline" onClick={() => activate(m)}>Activar</button>}
          </div>
        ))}
      </div>
    </Modal>
  );
}
