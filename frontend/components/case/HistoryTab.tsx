"use client";
import { History } from "lucide-react";
import { useApi } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/format";
import { Empty, Spinner } from "@/components/ui";

type Item = { id: string; created_at: string; actor: string | null; action: string; entity_type: string; summary: string };

export default function HistoryTab({ caseId }: { caseId: string }) {
  const { data, loading } = useApi<Item[]>(`/cases/${caseId}/activity`);
  if (loading && !data) return <div className="flex justify-center py-10"><Spinner /></div>;
  if (!data?.length) return <div className="panel"><Empty icon={<History className="h-5 w-5" />} title="Sin actividad" /></div>;
  return (
    <section className="panel p-5">
      <h3 className="mb-4 font-semibold">Historial cronológico</h3>
      <ol className="relative ml-2 border-l border-slate-200">
        {data.map((a) => (
          <li key={a.id} className="mb-4 ml-4">
            <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand-500" />
            <div className="text-xs text-slate-500">{fmtDateTime(a.created_at)} · {a.actor ?? "sistema"} · <span className="font-mono">{a.action}</span></div>
            <div className="text-sm">{a.summary}</div>
          </li>
        ))}
      </ol>
    </section>
  );
}
