"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { Municipality } from "@/lib/types";
import { fmtEur, fmtInt } from "@/lib/format";
import { LEVEL_COLORS, LEVEL_LABELS, COVERAGE_LABELS } from "@/lib/overlays";
import { ErrorBox, PageHeader, Spinner, Stat } from "@/components/ui";
import { DailyBars, HBars } from "@/components/charts";
import dynamic from "next/dynamic";

const Analytics3D = dynamic(() => import("@/components/dashboard/Analytics3D"), { ssr: false });

type Dash = {
  kpis: Record<string, number>;
  by_stage: { label: string; color: string; count: number }[];
  by_abandonment_level: { level: string; count: number }[];
  geography: { ccaa: string; province: string; municipality: string; ine: string; coverage: string; parcels: number; processed: number; cases: number }[];
  daily: { day: string; processed: number; cases: number; errors: number }[];
  open_legal_tasks: number;
  integration_errors_24h: number;
  costs_30d: number;
};

const KPI: [string, string][] = [
  ["parcels_detected", "Parcelas detectadas"],
  ["parcels_processed", "Parcelas procesadas"],
  ["parcels_pending", "Parcelas pendientes"],
  ["possible_abandoned", "Posibles viviendas en desuso"],
  ["cases", "Expedientes"],
  ["owners_identified", "Titulares identificados"],
  ["successions_pending", "Sucesiones pendientes"],
  ["contacts_found", "Contactos encontrados"],
  ["contacts_made", "Contactos realizados"],
  ["owners_interested", "Propietarios interesados"],
  ["offers_made", "Ofertas realizadas"],
  ["deals_closed", "Operaciones cerradas"],
];

export default function DashboardPage() {
  const [ine, setIne] = useState("");
  const zones = useApi<Municipality[]>("/municipalities?active=true&limit=100");
  const { data, error, loading } = useApi<Dash>(`/dashboard${ine ? `?municipality=${ine}` : ""}`);
  const coverage = useApi<{ municipalities_loaded: number; municipalities_spain_reference: number; by_status: Record<string, number>; by_ccaa: { ccaa_name: string; total: number }[] }>("/municipalities/coverage");

  return (
    <>
      <PageHeader
        title="Estadísticas"
        subtitle="Cifras calculadas en tiempo real a partir de la base de datos. Sin datos de ejemplo."
        actions={
          <select className="input w-56" value={ine} onChange={(e) => setIne(e.target.value)}>
            <option value="">Toda la plataforma</option>
            {zones.data?.map((z) => <option key={z.ine_code} value={z.ine_code}>{z.name}</option>)}
          </select>
        }
      />
      <div className="mb-5"><Analytics3D /></div>
      <ErrorBox error={error} />
      {loading && !data && <div className="flex justify-center py-16"><Spinner className="h-6 w-6" /></div>}
      {data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
            {KPI.map(([k, l]) => <Stat key={k} label={l} value={fmtInt(data.kpis[k])} />)}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Stat label="Tareas legales abiertas" value={fmtInt(data.open_legal_tasks)} hint={<Link className="text-brand-600 hover:underline" href="/tareas">Ver tareas</Link>} />
            <Stat label="Errores de integración (24 h)" value={fmtInt(data.integration_errors_24h)} accent={data.integration_errors_24h ? "#b45309" : undefined} hint={<Link className="text-brand-600 hover:underline" href="/fuentes">Ver consultas</Link>} />
            <Stat label="Costes externos (30 días)" value={fmtEur(data.costs_30d)} hint={<Link className="text-brand-600 hover:underline" href="/costes">Ver costes</Link>} />
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <section className="panel p-5 xl:col-span-2">
              <h3 className="font-semibold">Parcelas procesadas por día (30 días)</h3>
              <p className="mb-3 text-xs text-slate-500">Rastreo automático y consultas manuales.</p>
              <DailyBars data={data.daily} valueKey="processed" label="Parcelas" />
              {data.daily.some((d) => d.errors > 0) && (
                <p className="mt-2 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle className="h-3.5 w-3.5" /> {data.daily.reduce((a, d) => a + d.errors, 0)} errores de consulta en el periodo.</p>
              )}
            </section>
            <section className="panel p-5">
              <h3 className="mb-3 font-semibold">Parcelas por nivel de indicios</h3>
              {data.by_abandonment_level.length ? (
                <HBars rows={data.by_abandonment_level.map((r) => ({ label: LEVEL_LABELS[r.level] ?? r.level, value: r.count, color: LEVEL_COLORS[r.level] }))} />
              ) : <p className="text-sm text-slate-500">Aún no hay parcelas evaluadas.</p>}
            </section>
          </div>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            <section className="panel p-5">
              <h3 className="mb-3 font-semibold">Expedientes por estado</h3>
              <HBars rows={data.by_stage.map((s) => ({ label: s.label, value: s.count, color: s.color }))} />
            </section>
            <section className="panel overflow-hidden xl:col-span-2">
              <div className="p-5 pb-2"><h3 className="font-semibold">Por municipio</h3><p className="text-xs text-slate-500">Municipios con actividad (parcelas o expedientes).</p></div>
              <div className="max-h-96 overflow-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-2">Municipio</th><th className="px-3">Provincia</th><th className="px-3">CCAA</th><th className="px-3">Cobertura</th><th className="px-3 text-right">Parcelas</th><th className="px-3 text-right">Procesadas</th><th className="px-5 text-right">Expedientes</th></tr></thead>
                  <tbody>
                    {data.geography.length === 0 && <tr><td colSpan={7} className="px-5 py-6 text-center text-slate-500">Sin actividad todavía.</td></tr>}
                    {data.geography.map((g) => (
                      <tr key={g.ine} className="table-row"><td className="px-5 py-2 font-medium">{g.municipality}</td><td className="px-3">{g.province}</td><td className="px-3">{g.ccaa}</td><td className="px-3 text-xs">{COVERAGE_LABELS[g.coverage] ?? g.coverage}</td><td className="px-3 text-right tabular-nums">{fmtInt(g.parcels)}</td><td className="px-3 text-right tabular-nums">{fmtInt(g.processed)}</td><td className="px-5 text-right tabular-nums">{fmtInt(g.cases)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
          {coverage.data && (
            <section className="panel p-5">
              <h3 className="mb-1 font-semibold">Cobertura cartográfica nacional</h3>
              <p className="mb-3 text-xs text-slate-500">{fmtInt(coverage.data.municipalities_loaded)} de {fmtInt(coverage.data.municipalities_spain_reference)} municipios con límites oficiales cargados (IGN).</p>
              <div className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
                <HBars rows={Object.entries(coverage.data.by_status).map(([k, v]) => ({ label: COVERAGE_LABELS[k] ?? k, value: v, color: "#2563eb" }))} />
                <div className="mt-3 md:mt-0"><HBars rows={coverage.data.by_ccaa.map((r) => ({ label: r.ccaa_name, value: r.total, color: "#64748b" }))} /></div>
              </div>
            </section>
          )}
        </div>
      )}
    </>
  );
}
