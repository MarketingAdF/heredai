"use client";
import { useMemo, useState } from "react";
import { Inbox, SlidersHorizontal } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { CaseSummary, Municipality } from "@/lib/types";
import { OWNER_STATUS_LABELS } from "@/lib/format";
import CaseCard from "@/components/CaseCard";
import { Empty, ErrorBox, PageHeader, Spinner } from "@/components/ui";

const SORTS: [string, string][] = [
  ["abandono", "Mayor probabilidad de desuso"],
  ["complejidad", "Mayor complejidad legal"],
  ["interes", "Mayor interés comercial"],
  ["investigacion", "Mayor avance de investigación"],
  ["prioridad", "Prioridad"],
  ["seguimiento", "Próximo seguimiento"],
  ["precio", "Menor precio estimado"],
  ["superficie", "Mayor superficie"],
  ["antiguedad", "Mayor antigüedad"],
  ["recientes", "Más recientes"],
  ["actualizados", "Actualizados recientemente"],
];

export default function OpportunitiesPage() {
  const [sort, setSort] = useState("abandono");
  const [municipality, setMunicipality] = useState("");
  const [minA, setMinA] = useState(0);
  const [owner, setOwner] = useState("");
  const [succ, setSucc] = useState(false);
  const [contact, setContact] = useState(false);
  const qs = useMemo(() => {
    const p = new URLSearchParams({ sort, include_terminal: "false", limit: "200" });
    if (municipality) p.set("municipality", municipality);
    if (minA > 0) p.set("min_abandonment", String(minA));
    if (owner) p.set("owner_status", owner);
    if (succ) p.set("succession_pending", "true");
    if (contact) p.set("has_contact", "true");
    return p.toString();
  }, [sort, municipality, minA, owner, succ, contact]);
  const { data, error, loading } = useApi<{ total: number; items: CaseSummary[] }>(`/cases?${qs}`);
  const zones = useApi<Municipality[]>("/municipalities?active=true&limit=100");

  return (
    <>
      <PageHeader
        title="Bandeja de oportunidades"
        subtitle="Tres índices independientes: A · probabilidad de desuso de la vivienda, B · complejidad legal, C · interés comercial. Solo expedientes reales del CRM."
      />
      <div className="panel mb-5 flex flex-wrap items-end gap-3 p-3">
        <SlidersHorizontal className="mb-2 h-4 w-4 text-slate-400" />
        <label className="min-w-56 flex-1">
          <span className="label mb-1 block">Ordenar por</span>
          <select className="input" value={sort} onChange={(e) => setSort(e.target.value)}>
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="min-w-40">
          <span className="label mb-1 block">Zona</span>
          <select className="input" value={municipality} onChange={(e) => setMunicipality(e.target.value)}>
            <option value="">Todas</option>
            {zones.data?.map((z) => <option key={z.ine_code} value={z.ine_code}>{z.name}</option>)}
          </select>
        </label>
        <label className="min-w-56">
          <span className="label mb-1 block">Titularidad</span>
          <select className="input" value={owner} onChange={(e) => setOwner(e.target.value)}>
            <option value="">Cualquiera</option>
            {Object.entries(OWNER_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="w-44">
          <span className="label mb-1 block">Desuso mínimo: {minA}</span>
          <input type="range" min={0} max={100} step={5} value={minA} onChange={(e) => setMinA(+e.target.value)} className="w-full accent-brand-600" />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={succ} onChange={(e) => setSucc(e.target.checked)} /> Sucesión pendiente</label>
        <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={contact} onChange={(e) => setContact(e.target.checked)} /> Con vía de contacto</label>
      </div>
      <ErrorBox error={error} />
      {loading && !data && <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div>}
      {data && (
        <>
          <div className="mb-3 text-sm text-slate-500">{data.total} expedientes</div>
          {data.items.length === 0 ? (
            <div className="panel"><Empty icon={<Inbox className="h-5 w-5" />} title="Sin oportunidades con estos filtros">Las oportunidades aparecen cuando el rastreo crea expedientes o cuando creas una ficha desde el mapa.</Empty></div>
          ) : (
            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">{data.items.map((c) => <CaseCard key={c.id} c={c} />)}</div>
          )}
        </>
      )}
    </>
  );
}
