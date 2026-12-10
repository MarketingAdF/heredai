"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { can, useUser } from "@/lib/hooks";
import type { CaseDetail } from "@/lib/types";
import { fmtDate, fmtEur } from "@/lib/format";
import { Empty, ErrorBox, Field, Spinner } from "@/components/ui";

const KINDS: Record<string, string> = { oferta: "Oferta", contraoferta: "Contraoferta", senal: "Señal / arras", compraventa: "Compraventa" };
const STATUS: Record<string, string> = { abierta: "Abierta", aceptada: "Aceptada", rechazada: "Rechazada", cerrada: "Cerrada" };

export default function DealsTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const [f, setF] = useState({ kind: "oferta", amount: "", deal_date: new Date().toISOString().slice(0, 10), status: "abierta", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <section className="panel p-5 xl:col-span-2">
        <h3 className="mb-3 font-semibold">Operaciones</h3>
        {c.deals.length === 0 ? <Empty title="Sin ofertas ni operaciones" /> : (
          <table className="w-full text-sm">
            <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="py-2">Tipo</th><th>Importe</th><th>Fecha</th><th>Estado</th><th>Notas</th></tr></thead>
            <tbody>{c.deals.map((d) => <tr key={d.id} className="table-row"><td className="py-2">{KINDS[d.kind] ?? d.kind}</td><td className="tabular-nums">{fmtEur(d.amount)}</td><td>{fmtDate(d.date)}</td><td>{STATUS[d.status] ?? d.status}</td><td className="text-slate-500">{d.notes}</td></tr>)}</tbody>
          </table>
        )}
      </section>
      {can(user, "agent") && (
        <section className="panel p-5">
          <h3 className="mb-3 font-semibold">Registrar operación</h3>
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault(); setBusy(true); setError(null);
            try { await api(`/cases/${c.id}/deals`, { method: "POST", json: { ...f, amount: f.amount ? Number(f.amount) : null, notes: f.notes || null } }); setF({ ...f, amount: "", notes: "" }); reload(); } catch (err) { setError(err); } finally { setBusy(false); }
          }}>
            <Field label="Tipo"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Importe (€)"><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
            <Field label="Fecha"><input className="input" type="date" value={f.deal_date} onChange={(e) => setF({ ...f, deal_date: e.target.value })} /></Field>
            <Field label="Estado"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field label="Notas"><textarea className="input" rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <ErrorBox error={error} />
            <button className="btn-brand w-full" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Guardar</button>
          </form>
        </section>
      )}
    </div>
  );
}
