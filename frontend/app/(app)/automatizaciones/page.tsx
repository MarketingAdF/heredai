"use client";
import { useState } from "react";
import { Coins, KeyRound, Play, Save } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { Automation, JobRun } from "@/lib/types";
import { fmtDateTime, fmtEur } from "@/lib/format";
import { ErrorBox, Notice, PageHeader, Spinner } from "@/components/ui";

const STATUS_TONE: Record<string, string> = { success: "bg-emerald-50 text-emerald-700", failed: "bg-red-50 text-red-700", running: "bg-sky-50 text-sky-700", queued: "bg-slate-100 text-slate-600", partial: "bg-amber-50 text-amber-800", skipped: "bg-slate-100 text-slate-500" };

function AutoRow({ a, onChange }: { a: Automation; onChange: () => void }) {
  const user = useUser();
  const [cron, setCron] = useState(a.cron);
  const [config, setConfig] = useState(JSON.stringify(a.config ?? {}, null, 0));
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  async function patch(json: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try { await api(`/automations/${a.key}`, { method: "PATCH", json }); onChange(); } catch (e) { setError(e); } finally { setBusy(false); }
  }
  return (
    <div className="panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{a.name}</span>
            {a.may_incur_cost && <span className="chip bg-amber-50 text-amber-800"><Coins className="h-3 w-3" /> Genera coste</span>}
            {a.requires_credentials && <span className="chip bg-slate-100 text-slate-600"><KeyRound className="h-3 w-3" /> {a.requires_credentials}</span>}
            {a.last_status && <span className={`chip ${STATUS_TONE[a.last_status] ?? ""}`}>{a.last_status}</span>}
          </div>
          <p className="mt-1 text-sm text-slate-500">{a.description}</p>
          <p className="mt-1 text-xs text-slate-400">Última: {fmtDateTime(a.last_run_at)} · Próxima: {a.enabled ? fmtDateTime(a.next_run_at) : "—"}</p>
          {a.last_error && <p className="mt-1 text-xs text-red-600">{a.last_error}</p>}
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="h-4 w-4 accent-brand-600" checked={a.enabled} disabled={!can(user, "admin") || busy} onChange={(e) => patch({ enabled: e.target.checked })} />
          {a.enabled ? "Activa" : "Inactiva"}
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label><span className="label mb-1 block">Cron (Europe/Madrid)</span><input className="input w-40 font-mono" value={cron} onChange={(e) => setCron(e.target.value)} disabled={!can(user, "admin")} /></label>
        <label className="min-w-64 flex-1"><span className="label mb-1 block">Configuración (JSON)</span><input className="input font-mono text-xs" value={config} onChange={(e) => setConfig(e.target.value)} disabled={!can(user, "admin")} /></label>
        {can(user, "admin") && <button className="btn-outline" disabled={busy} onClick={() => { let cfg; try { cfg = JSON.parse(config); } catch { setError(new Error("JSON de configuración no válido")); return; } patch({ cron, config: cfg }); }}><Save className="h-4 w-4" /> Guardar</button>}
        {can(user, "analyst") && a.key !== "busqueda_web" && <button className="btn-primary" disabled={busy} onClick={async () => { setError(null); try { await api(`/automations/${a.key}/run`, { method: "POST" }); onChange(); } catch (e) { setError(e); } }}><Play className="h-4 w-4" /> Ejecutar ahora</button>}
      </div>
      {error ? <div className="mt-2"><ErrorBox error={error} /></div> : null}
    </div>
  );
}

export default function AutomationsPage() {
  const autos = useApi<Automation[]>("/automations");
  const runs = useApi<JobRun[]>("/job-runs?limit=100");
  const reload = () => { autos.reload(); runs.reload(); };
  return (
    <>
      <PageHeader title="Automatizaciones" subtitle="Tareas programadas ejecutadas por Celery (worker + beat). Toda ejecución queda registrada con estado, resultado, errores, fuente, coste y reintentos." actions={<button className="btn-outline" onClick={reload}>Actualizar</button>} />
      <Notice tone="info">Las automatizaciones que generan coste no pueden activarse sin un presupuesto autorizado por un administrador (sección Costes). Ninguna automatización envía comunicaciones a personas.</Notice>
      <div className="mt-4 space-y-3">
        <ErrorBox error={autos.error} />
        {autos.loading && !autos.data && <Spinner />}
        {autos.data?.map((a) => <AutoRow key={a.key} a={a} onChange={reload} />)}
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Historial de ejecuciones</h2>
      <div className="panel overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Fecha</th><th>Automatización</th><th>Estado</th><th>Resultado</th><th>Error</th><th>Fuente</th><th className="text-right">Coste</th><th className="text-right">Reint.</th><th className="px-4">Lanzada por</th></tr></thead>
          <tbody>
            {runs.data?.length === 0 && <tr><td colSpan={9} className="px-4 py-6 text-center text-slate-500">Sin ejecuciones todavía.</td></tr>}
            {runs.data?.map((r) => (
              <tr key={r.id} className="table-row align-top">
                <td className="whitespace-nowrap px-4 py-2">{fmtDateTime(r.created_at)}</td>
                <td>{r.automation_key ?? r.task_name}</td>
                <td><span className={`chip ${STATUS_TONE[r.status] ?? ""}`}>{r.status}</span></td>
                <td className="max-w-xs truncate font-mono text-[10px]" title={JSON.stringify(r.result)}>{JSON.stringify(r.result)}</td>
                <td className="max-w-xs truncate text-red-600" title={r.error ?? ""}>{r.error}</td>
                <td>{r.source_key ?? "—"}</td>
                <td className="text-right tabular-nums">{fmtEur(r.cost_eur)}</td>
                <td className="text-right">{r.retries}</td>
                <td className="px-4">{r.triggered_by ?? "programada"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
