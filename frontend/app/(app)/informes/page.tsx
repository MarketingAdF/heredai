"use client";
import { useState } from "react";
import { Download, FileText, RefreshCw } from "lucide-react";
import { api, getToken } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/format";
import { Empty, ErrorBox, PageHeader, Spinner } from "@/components/ui";

type Report = { id: string; date: string; scope: string; created_at: string; summary: Record<string, number | string> };

async function download(id: string, format: "md" | "csv", date: string) {
  const res = await fetch(`/api/reports/${id}?format=${format}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download = `informe_${date}.${format}`;
  a.click();
}

const LABELS: Record<string, string> = { cells_processed: "Sectores procesados", parcels_processed: "Parcelas procesadas", parcels_discarded: "Parcelas descartadas", new_candidates: "Nuevos candidatos", new_cases_total: "Nuevos expedientes", cases_updated: "Expedientes actualizados", ownerships_verified: "Titularidades verificadas", successions_pending: "Sucesiones pendientes", new_contact_leads: "Nuevas vías de contacto" };

export default function ReportsPage() {
  const user = useUser();
  const { data, error, loading, reload } = useApi<Report[]>("/reports");
  const [sel, setSel] = useState<string | null>(null);
  const detail = useApi<{ markdown: string }>(sel ? `/reports/${sel}` : null);
  const [busy, setBusy] = useState(false);
  const [genErr, setGenErr] = useState<unknown>(null);
  return (
    <>
      <PageHeader title="Informes diarios" subtitle="Resumen automático de la actividad: zonas analizadas, parcelas, candidatos, expedientes, titularidades, sucesiones, contactos, errores y costes." actions={
        can(user, "analyst") && <button className="btn-brand" disabled={busy} onClick={async () => { setBusy(true); setGenErr(null); try { await api("/reports/generate", { method: "POST" }); reload(); } catch (e) { setGenErr(e); } finally { setBusy(false); } }}>{busy ? <Spinner className="h-4 w-4 text-white" /> : <RefreshCw className="h-4 w-4" />} Generar (ayer)</button>
      } />
      <ErrorBox error={error ?? genErr} />
      {loading && !data ? <Spinner /> : !data?.length ? <div className="panel"><Empty icon={<FileText className="h-5 w-5" />} title="Sin informes">Se generan cada día a las 06:35 o manualmente.</Empty></div> : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
          <div className="space-y-2 xl:col-span-2">
            {data.map((r) => (
              <button key={r.id} onClick={() => setSel(r.id)} className={`panel w-full p-4 text-left ${sel === r.id ? "ring-2 ring-brand-500" : ""}`}>
                <div className="flex items-center justify-between"><span className="font-semibold">Informe del {r.date}</span><span className="text-xs text-slate-400">{fmtDateTime(r.created_at)}</span></div>
                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
                  {Object.entries(r.summary).filter(([k]) => k !== "date").map(([k, v]) => <div key={k} className="flex justify-between"><span className="text-slate-500">{LABELS[k] ?? k}</span><span className="tabular-nums">{String(v)}</span></div>)}
                </div>
                <div className="mt-2 flex gap-2">
                  <span role="button" className="btn-outline px-2 py-1 text-xs" onClick={(e) => { e.stopPropagation(); download(r.id, "md", r.date); }}><Download className="h-3 w-3" /> Markdown</span>
                  <span role="button" className="btn-outline px-2 py-1 text-xs" onClick={(e) => { e.stopPropagation(); download(r.id, "csv", r.date); }}><Download className="h-3 w-3" /> CSV</span>
                </div>
              </button>
            ))}
          </div>
          <div className="panel p-5 xl:col-span-3">
            {!sel ? <Empty title="Selecciona un informe" /> : detail.loading && !detail.data ? <Spinner /> : <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{detail.data?.markdown}</pre>}
          </div>
        </div>
      )}
    </>
  );
}
