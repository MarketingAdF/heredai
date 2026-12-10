"use client";
import Link from "next/link";
import { useState } from "react";
import { Scale } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { LegalTask } from "@/lib/types";
import { TASK_STATUS_LABELS } from "@/lib/format";
import { Empty, ErrorBox, PageHeader, Spinner } from "@/components/ui";
import { TaskRow } from "@/components/case/TasksTab";

export default function TasksPage() {
  const [status, setStatus] = useState("");
  const { data, error, loading, reload } = useApi<(LegalTask & { case_title?: string })[]>(`/legal-tasks${status ? `?status=${status}` : ""}`);
  return (
    <>
      <PageHeader title="Tareas legales" subtitle="Cola de gestiones manuales: notas simples, certificados, consultas notariales, edictos… Cada una con base jurídica y sede oficial." actions={
        <select className="input w-52" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Todos los estados</option>
          {Object.entries(TASK_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      } />
      <ErrorBox error={error} />
      {loading && !data ? <div className="flex justify-center py-10"><Spinner className="h-6 w-6" /></div> : !data?.length ? (
        <div className="panel"><Empty icon={<Scale className="h-5 w-5" />} title="No hay tareas">Crea tareas desde la pestaña «Tareas legales» de cada expediente.</Empty></div>
      ) : (
        <div className="space-y-2">
          {data.map((t) => (
            <div key={t.id}>
              {t.case_id && <Link href={`/expedientes/${t.case_id}`} className="mb-0.5 block text-xs text-slate-500 hover:text-brand-600">{t.case_code} · {t.case_title}</Link>}
              <TaskRow t={t} onChange={reload} />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
