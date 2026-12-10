"use client";
import { useState } from "react";
import clsx from "clsx";
import { ExternalLink, RefreshCw } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { DataSource } from "@/lib/types";
import { fmtDateTime } from "@/lib/format";
import { ErrorBox, Notice, PageHeader, Spinner } from "@/components/ui";

type Query = { id: string; created_at: string; source_key: string; operation: string; params: Record<string, unknown>; ok: boolean; status_code: number | null; error: string | null; duration_ms: number | null; via: string; actor: string | null; purpose: string | null };
type Audit = { id: string; created_at: string; actor: string | null; action: string; entity_type: string; entity_id: string | null; summary: string };

const STATUS: Record<string, string> = { operativa: "bg-emerald-50 text-emerald-700", degradada: "bg-amber-50 text-amber-800", no_disponible: "bg-red-50 text-red-700", no_configurada: "bg-slate-100 text-slate-600", pendiente_autorizacion: "bg-violet-50 text-violet-700", manual: "bg-sky-50 text-sky-700", pendiente: "bg-slate-100 text-slate-600" };

export default function SourcesPage() {
  const user = useUser();
  const [tab, setTab] = useState<"fuentes" | "consultas" | "auditoria">("fuentes");
  const sources = useApi<DataSource[]>("/sources");
  const [onlyErr, setOnlyErr] = useState(false);
  const queries = useApi<Query[]>(tab === "consultas" && can(user, "analyst") ? `/source-queries?limit=300${onlyErr ? "&only_errors=true" : ""}` : null);
  const audit = useApi<Audit[]>(tab === "auditoria" && can(user, "admin") ? "/audit-log?limit=300" : null);
  const [checking, setChecking] = useState(false);
  const [checkErr, setCheckErr] = useState<unknown>(null);

  return (
    <>
      <PageHeader title="Fuentes, consultas y auditoría" subtitle="Estado de cada integración, registro de todas las consultas externas y trazabilidad de acciones (RGPD / LOPDGDD)." actions={
        can(user, "analyst") && tab === "fuentes" && <button className="btn-outline" disabled={checking} onClick={async () => { setChecking(true); setCheckErr(null); try { await api("/sources/check", { method: "POST" }); sources.reload(); } catch (e) { setCheckErr(e); } finally { setChecking(false); } }}>{checking ? <Spinner /> : <RefreshCw className="h-4 w-4" />} Comprobar conexiones</button>
      } />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {([["fuentes", "Fuentes"], ["consultas", "Registro de consultas"], ["auditoria", "Auditoría"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={clsx("border-b-2 px-3 py-2 text-sm", tab === k ? "border-slate-900 font-medium" : "border-transparent text-slate-500")}>{l}</button>
        ))}
      </div>
      <ErrorBox error={checkErr} />
      {tab === "fuentes" && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {sources.data?.map((s) => (
            <div key={s.key} className="panel p-4">
              <div className="flex items-start justify-between gap-2">
                <div><div className="font-semibold">{s.name}</div><div className="text-xs text-slate-500">{s.kind} · {s.licence ?? "—"}</div></div>
                <span className={`chip ${STATUS[s.status] ?? "bg-slate-100 text-slate-600"}`}>{s.status.replace(/_/g, " ")}</span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div><span className="text-slate-500">Coste: </span>{s.cost ?? "—"}</div>
                <div><span className="text-slate-500">Automatización: </span>{s.automation ?? "—"}</div>
                <div className="col-span-2"><span className="text-slate-500">Límites: </span>{s.limits ?? "—"}</div>
                <div><span className="text-slate-500">Consultas 24 h: </span>{s.queries_24h} ({s.ok_24h} correctas)</div>
                <div><span className="text-slate-500">Comprobada: </span>{fmtDateTime(s.last_check_at)}</div>
              </div>
              {s.last_check_result && <div className="mt-1 text-xs text-slate-600">{s.last_check_result}</div>}
              <div className="mt-2 flex gap-3 text-xs">
                <a className="inline-flex items-center gap-1 text-brand-600 hover:underline" href={s.url} target="_blank" rel="noreferrer">Servicio <ExternalLink className="h-3 w-3" /></a>
                {s.terms_url && <a className="inline-flex items-center gap-1 text-brand-600 hover:underline" href={s.terms_url} target="_blank" rel="noreferrer">Condiciones <ExternalLink className="h-3 w-3" /></a>}
              </div>
            </div>
          ))}
        </div>
      )}
      {tab === "consultas" && (
        !can(user, "analyst") ? <Notice tone="info">Solo analistas y administradores.</Notice> : (
          <div className="panel overflow-x-auto">
            <div className="p-3"><label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={onlyErr} onChange={(e) => setOnlyErr(e.target.checked)} /> Solo errores</label></div>
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Fecha</th><th>Fuente</th><th>Operación</th><th>Vía</th><th>Resultado</th><th className="text-right">ms</th><th>Usuario</th><th>Finalidad</th><th className="px-4">Parámetros</th></tr></thead>
              <tbody>
                {queries.data?.map((q) => (
                  <tr key={q.id} className="table-row align-top">
                    <td className="whitespace-nowrap px-4 py-1.5">{fmtDateTime(q.created_at)}</td><td>{q.source_key}</td><td>{q.operation}</td><td>{q.via}</td>
                    <td className={q.ok ? "text-emerald-700" : "text-red-600"}>{q.ok ? `OK ${q.status_code ?? ""}` : <span title={q.error ?? ""}>{(q.error ?? "error").slice(0, 70)}</span>}</td>
                    <td className="text-right tabular-nums">{q.duration_ms ?? "—"}</td><td>{q.actor ?? "sistema"}</td><td className="max-w-40 truncate">{q.purpose}</td>
                    <td className="max-w-64 truncate px-4 font-mono text-[10px]" title={JSON.stringify(q.params)}>{JSON.stringify(q.params)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
      {tab === "auditoria" && (
        !can(user, "admin") ? <Notice tone="info">Solo administradores.</Notice> : (
          <div className="panel overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-left text-[10px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Fecha</th><th>Usuario</th><th>Acción</th><th>Entidad</th><th className="px-4">Resumen</th></tr></thead>
              <tbody>{audit.data?.map((a) => <tr key={a.id} className="table-row"><td className="whitespace-nowrap px-4 py-1.5">{fmtDateTime(a.created_at)}</td><td>{a.actor ?? "sistema"}</td><td className="font-mono">{a.action}</td><td>{a.entity_type}</td><td className="px-4">{a.summary}</td></tr>)}</tbody>
            </table>
          </div>
        )
      )}
    </>
  );
}
