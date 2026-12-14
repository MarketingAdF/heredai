"use client";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import { ArrowLeft, MapPinned, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { CaseDetail, Stage } from "@/lib/types";
import { ErrorBox, LevelBadge, Spinner, StageBadge } from "@/components/ui";
import SummaryTab from "@/components/case/SummaryTab";
import TopStar from "@/components/case/TopStar";
import OwnershipTab from "@/components/case/OwnershipTab";
import ContactTab from "@/components/case/ContactTab";
import FilesTab from "@/components/case/FilesTab";
import EvidenceTab from "@/components/case/EvidenceTab";
import TasksTab from "@/components/case/TasksTab";
import DealsTab from "@/components/case/DealsTab";
import HistoryTab from "@/components/case/HistoryTab";
import FullSearch from "@/components/case/FullSearch";

const TABS = [
  ["resumen", "Resumen"],
  ["titularidad", "Titularidad y herencia"],
  ["contacto", "Contacto"],
  ["archivos", "Notas y archivos"],
  ["evidencias", "Evidencias"],
  ["tareas", "Tareas legales"],
  ["operaciones", "Operaciones"],
  ["historial", "Historial"],
] as const;

export default function CaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const user = useUser();
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("resumen");
  const { data: c, error, reload } = useApi<CaseDetail>(`/cases/${id}`);
  const stages = useApi<Stage[]>("/pipeline-stages");
  const [busy, setBusy] = useState(false);

  async function changeStage(stage_id: string) {
    setBusy(true);
    try {
      await api(`/cases/${id}`, { method: "PATCH", json: { stage_id } });
      await reload();
    } finally {
      setBusy(false);
    }
  }

  function showOnMap() {
    if (!c?.lon || !c?.lat) return;
    const saved = JSON.parse(localStorage.getItem("ii.mapview.v1") ?? "{}");
    localStorage.setItem("ii.mapview.v1", JSON.stringify({ ...saved, center: [c.lon, c.lat], zoom: 18 }));
    router.push("/");
  }

  async function remove() {
    if (!confirm("¿Archivar este expediente? Quedará fuera de las listas (borrado lógico).")) return;
    await api(`/cases/${id}`, { method: "DELETE" });
    router.push("/expedientes");
  }

  if (error) return <ErrorBox error={error} />;
  if (!c) return <div className="flex justify-center py-20"><Spinner className="h-6 w-6" /></div>;

  return (
    <>
      <Link href="/expedientes" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-900"><ArrowLeft className="h-4 w-4" /> Expedientes</Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="font-mono text-xs text-slate-400">{c.code} · RC {c.cadastral_ref ?? "—"}</div>
          <h1 className="text-2xl font-semibold tracking-tight">{c.title}</h1>
          {c.scores.top && <TopStar label className="mt-1" />}
          <div className="mt-1 text-sm text-slate-500">{[c.address, c.municipality, c.province].filter(Boolean).join(" · ")}</div>
          <div className="mt-2 flex flex-wrap gap-1.5"><StageBadge stage={c.stage} /><LevelBadge level={c.scores.abandonment_level} /></div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {can(user, "analyst") && <FullSearch caseId={c.id} onDone={reload} />}
          <select className="input w-full sm:w-60" value={c.stage?.id ?? ""} disabled={busy || !can(user, "agent")} onChange={(e) => changeStage(e.target.value)}>
            {stages.data?.filter((s) => s.active !== false).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
          {c.lon && <button className="btn-outline" onClick={showOnMap}><MapPinned className="h-4 w-4" /> Ver en mapa</button>}
          {can(user, "analyst") && <button className="btn-danger" onClick={remove} title="Archivar"><Trash2 className="h-4 w-4" /></button>}
        </div>
      </div>
      <div className="mb-5 flex gap-1 overflow-x-auto border-b border-slate-200">
        {TABS.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={clsx("whitespace-nowrap border-b-2 px-3 py-2 text-sm transition", tab === k ? "border-slate-900 font-medium text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800")}>
            {l}
          </button>
        ))}
      </div>
      {tab === "resumen" && <SummaryTab c={c} reload={reload} />}
      {tab === "titularidad" && <OwnershipTab c={c} reload={reload} />}
      {tab === "contacto" && <ContactTab c={c} reload={reload} />}
      {tab === "archivos" && <FilesTab c={c} reload={reload} />}
      {tab === "evidencias" && <EvidenceTab c={c} reload={reload} />}
      {tab === "tareas" && <TasksTab c={c} reload={reload} />}
      {tab === "operaciones" && <DealsTab c={c} reload={reload} />}
      {tab === "historial" && <HistoryTab caseId={c.id} />}
    </>
  );
}
