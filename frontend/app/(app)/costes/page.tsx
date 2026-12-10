"use client";
import { useState } from "react";
import { Save, ShieldAlert } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import { fmtBytes, fmtEur, fmtInt } from "@/lib/format";
import { ErrorBox, Notice, PageHeader, Spinner, Stat } from "@/components/ui";
import { DailyBars } from "@/components/charts";

type Budget = { category: string; monthly_limit_eur: number; daily_limit_eur: number; hard_stop: boolean; spent_month_eur: number; authorized_by: string | null };
type Costs = { period_days: number; by_category: { category: string; amount_eur: number; entries: number }[]; by_day: { day: string; amount_eur: number }[]; budgets: Budget[]; total_eur: number; storage_bytes: number; external_queries_30d: Record<string, number> };

const CAT: Record<string, string> = { ia: "Inteligencia artificial", apis: "APIs de terceros (búsqueda web…)", cartografia: "Cartografía", almacenamiento: "Almacenamiento", registro: "Registro / notas simples", otros: "Otros" };

function BudgetRow({ b, onSaved }: { b: Budget; onSaved: () => void }) {
  const user = useUser();
  const [f, setF] = useState({ monthly: String(b.monthly_limit_eur), daily: String(b.daily_limit_eur), hard: b.hard_stop });
  const [error, setError] = useState<unknown>(null);
  const pct = b.monthly_limit_eur ? Math.min(100, (b.spent_month_eur / b.monthly_limit_eur) * 100) : 0;
  return (
    <tr className="table-row align-top">
      <td className="px-4 py-3"><div className="font-medium">{CAT[b.category] ?? b.category}</div><div className="text-xs text-slate-500">{b.authorized_by ? `Autorizado por ${b.authorized_by}` : "Sin autorización (0 €)"}</div></td>
      <td className="py-3"><div className="tabular-nums">{fmtEur(b.spent_month_eur)}</div><div className="mt-1 h-1.5 w-28 rounded-full bg-slate-100"><div className="h-1.5 rounded-full" style={{ width: `${pct}%`, background: pct > 90 ? "#dc2626" : "#2563eb" }} /></div></td>
      <td className="py-3"><input className="input w-28" type="number" min={0} step="0.01" value={f.monthly} disabled={!can(user, "admin")} onChange={(e) => setF({ ...f, monthly: e.target.value })} /></td>
      <td className="py-3"><input className="input w-28" type="number" min={0} step="0.01" value={f.daily} disabled={!can(user, "admin")} onChange={(e) => setF({ ...f, daily: e.target.value })} /></td>
      <td className="py-3"><label className="flex items-center gap-1.5 text-xs"><input type="checkbox" className="accent-brand-600" checked={f.hard} disabled={!can(user, "admin")} onChange={(e) => setF({ ...f, hard: e.target.checked })} /> Bloqueo al superar</label></td>
      <td className="px-4 py-3">{can(user, "admin") && <button className="btn-outline" onClick={async () => { setError(null); try { await api(`/costs/budgets/${b.category}`, { method: "PUT", json: { monthly_limit_eur: Number(f.monthly), daily_limit_eur: Number(f.daily), hard_stop: f.hard } }); onSaved(); } catch (e) { setError(e); } }}><Save className="h-4 w-4" /> Autorizar</button>}{error ? <ErrorBox error={error} /> : null}</td>
    </tr>
  );
}

export default function CostsPage() {
  const { data, error, loading, reload } = useApi<Costs>("/costs?days=30");
  return (
    <>
      <PageHeader title="Control de costes" subtitle="Gasto real registrado por cada llamada de pago. Sin presupuesto autorizado, el límite es 0 € y el servicio no se ejecuta." />
      <Notice tone="warn"><span className="flex items-center gap-2"><ShieldAlert className="h-4 w-4" /> Ningún servicio externo de pago se usa sin que un administrador fije y autorice aquí un presupuesto.</span></Notice>
      <ErrorBox error={error} />
      {loading && !data ? <Spinner /> : data && (
        <div className="mt-5 space-y-5">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Gasto (30 días)" value={fmtEur(data.total_eur)} />
            <Stat label="Almacenamiento de archivos" value={fmtBytes(data.storage_bytes)} />
            <Stat label="Consultas externas (30 días)" value={fmtInt(Object.values(data.external_queries_30d).reduce((a, b) => a + b, 0))} hint="Fuentes públicas gratuitas incluidas" />
            <Stat label="Categorías con gasto" value={fmtInt(data.by_category.length)} />
          </div>
          <section className="panel overflow-x-auto">
            <div className="p-5 pb-2"><h3 className="font-semibold">Presupuestos</h3></div>
            <table className="w-full text-sm">
              <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="px-4 py-2">Categoría</th><th>Gastado (mes)</th><th>Límite mensual (€)</th><th>Límite diario (€)</th><th>Control</th><th className="px-4" /></tr></thead>
              <tbody>{data.budgets.map((b) => <BudgetRow key={b.category} b={b} onSaved={reload} />)}</tbody>
            </table>
          </section>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <section className="panel p-5"><h3 className="mb-3 font-semibold">Gasto diario (€)</h3><DailyBars data={data.by_day} valueKey="amount_eur" label="€" color="#d97706" /></section>
            <section className="panel p-5">
              <h3 className="mb-3 font-semibold">Consultas por fuente (30 días)</h3>
              <table className="w-full text-sm"><tbody>{Object.entries(data.external_queries_30d).sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k} className="table-row"><td className="py-1.5">{k}</td><td className="text-right tabular-nums">{fmtInt(v)}</td></tr>)}</tbody></table>
            </section>
          </div>
        </div>
      )}
    </>
  );
}
