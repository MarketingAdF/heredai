"use client";
import { useEffect, useState } from "react";
import { ExternalLink, Ruler, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import { fmtEur, fmtInt, fmtM2, fmtNum } from "@/lib/format";
import { ErrorBox, Spinner } from "@/components/ui";

type Sup = {
  disponible: boolean; motivo?: string; parcela_m2: number | null; construida_m2: number | null; vivienda_m2: number | null; util_aprox_m2: number | null;
  otros_usos: { uso: string; m2: number }[]; viviendas: number; m2_por_vivienda: number | null; plantas: number | null; anio_construccion: number | null; estado_catastro: string | null;
};
type Venta = { ambito: string; periodo: string; eur_m2: number; criterio: string; eur_m2_reciente: number | null; tasaciones: number | null; variacion_anual_pct: number | null; periodo_anterior?: string };
type Alq = { anio: number; tipo: string; renta_mediana: number; renta_p25: number | null; renta_p75: number | null; superficie_mediana: number; eur_m2_mes: number; contratos: number | null };
type Calc = { m2_usados: number | null; valor_mercado?: number; valor_rehabilitada?: number; coste_reforma?: number; reforma_eur_m2?: number; valor_objetivo?: number; alquiler_mes?: number; rentabilidad_bruta_pct?: number };
type Valoracion = {
  superficie: Sup;
  mercado: { disponible: boolean; motivo?: string; municipio?: string; venta?: Venta | null; alquiler?: Alq | null; calculo?: Calc; fuentes?: { nombre: string; url: string }[]; avisos?: string[]; metodo?: string; notariado_url?: string };
};

const ESTADO: Record<string, string> = { functional: "en uso", declined: "deficiente", ruin: "ruina" };

/** Superficie (Catastro) y estudio de precio de la zona (Ministerio de Vivienda), con valor objetivo. */
export default function ValuationPanel({ caseId, version, onSaved }: { caseId: string; version: string; onSaved: () => void }) {
  const user = useUser();
  const [reforma, setReforma] = useState("");
  const [aplicada, setAplicada] = useState<string>("");
  const path = `/cases/${caseId}/valoracion${aplicada ? `?reforma_eur_m2=${aplicada}` : ""}`;
  const { data, error, loading } = useApi<Valoracion>(path, [path, version]);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState<unknown>(null);
  const [guardado, setGuardado] = useState(false);

  useEffect(() => {
    const r = data?.mercado.calculo?.reforma_eur_m2;
    if (r && !reforma) setReforma(String(r));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const s = data?.superficie;
  const m = data?.mercado;
  const c = m?.calculo ?? ({} as Calc);

  async function guardar() {
    setBusy(true); setSaveErr(null);
    try {
      const body: Record<string, number> = {};
      if (c.valor_rehabilitada || c.valor_mercado) body.potential_value = (c.valor_rehabilitada ?? c.valor_mercado)!;
      if (c.coste_reforma) body.rehab_cost = c.coste_reforma;
      if (c.valor_objetivo !== undefined) body.estimated_price = c.valor_objetivo;
      else if (c.valor_mercado) body.estimated_price = c.valor_mercado;
      await api(`/cases/${caseId}`, { method: "PATCH", json: body });
      setGuardado(true);
      onSaved();
    } catch (e) { setSaveErr(e); } finally { setBusy(false); }
  }

  return (
    <section className="panel p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="flex items-center gap-2 font-semibold"><Ruler className="h-4 w-4 text-slate-500" /> Valor y superficie</h3>
        {loading && <Spinner className="h-4 w-4" />}
      </div>
      <ErrorBox error={error} />
      {!data && loading && <p className="text-sm text-slate-500">Consultando Catastro y Ministerio de Vivienda… la primera vez tarda unos segundos.</p>}

      {s && (
        <div>
          <div className="label mb-2">Superficie según el Catastro</div>
          {!s.disponible ? <p className="text-sm text-slate-500">{s.motivo ?? "Sin datos de superficie. Pulsa «Buscar titular y contacto» para consultar el Catastro."}</p> : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Big v={fmtM2(s.vivienda_m2)} k="vivienda (construidos)" />
                <Big v={s.util_aprox_m2 ? `≈ ${fmtM2(s.util_aprox_m2)}` : "—"} k="útiles aproximados" />
                <Big v={fmtM2(s.parcela_m2)} k="parcela" />
                <Big v={fmtM2(s.construida_m2)} k="construidos en total" />
              </div>
              <p className="mt-2 text-xs text-slate-600">
                {s.viviendas > 1 ? `${s.viviendas} viviendas (≈ ${fmtM2(s.m2_por_vivienda)} cada una)` : "1 vivienda"}
                {s.plantas ? ` · ${s.plantas} planta${s.plantas > 1 ? "s" : ""}` : ""}
                {s.anio_construccion ? ` · construida en ${s.anio_construccion}` : ""}
                {s.estado_catastro ? ` · estado en Catastro: ${ESTADO[s.estado_catastro] ?? s.estado_catastro}` : ""}
                {s.otros_usos.length > 0 && ` · además: ${s.otros_usos.map((o) => `${o.uso.toLowerCase()} ${fmtInt(o.m2)} m²`).join(", ")}`}
              </p>
            </>
          )}
        </div>
      )}

      {m && (
        <div className="mt-5">
          <div className="label mb-2">Precio de la zona</div>
          {!m.disponible ? <p className="text-sm text-slate-500">{m.motivo ?? m.avisos?.join(" ") ?? "Sin datos del Ministerio para este municipio."}</p> : (
            <div className="grid gap-3 sm:grid-cols-2">
              {m.venta && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">Venta · valor tasado medio</div>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span className="text-2xl font-semibold tabular-nums">{fmtInt(m.venta.eur_m2)} €/m²</span>
                    {m.venta.variacion_anual_pct !== null && (
                      <span className={`flex items-center gap-0.5 text-xs font-medium ${m.venta.variacion_anual_pct >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                        {m.venta.variacion_anual_pct >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                        {m.venta.variacion_anual_pct > 0 ? "+" : ""}{fmtNum(m.venta.variacion_anual_pct)} % en un año
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {m.venta.ambito}, {m.venta.criterio}. {m.venta.periodo}{m.venta.tasaciones ? ` · ${fmtInt(m.venta.tasaciones)} tasaciones` : ""}.
                    {m.venta.eur_m2_reciente ? ` Vivienda reciente: ${fmtInt(m.venta.eur_m2_reciente)} €/m².` : ""}
                  </p>
                </div>
              )}
              {m.alquiler && (
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="text-xs text-slate-500">Alquiler · renta mediana del municipio</div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{fmtNum(m.alquiler.eur_m2_mes, 2)} €/m² al mes</div>
                  <p className="mt-1 text-xs text-slate-600">
                    {m.alquiler.tipo}: {fmtEur(m.alquiler.renta_mediana)}/mes por {fmtM2(m.alquiler.superficie_mediana)} (la mitad de los alquileres entre {fmtEur(m.alquiler.renta_p25)} y {fmtEur(m.alquiler.renta_p75)}). Año {m.alquiler.anio}{m.alquiler.contratos ? ` · ${fmtInt(m.alquiler.contratos)} viviendas` : ""}.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {m?.disponible && c.m2_usados && (
        <div className="mt-5">
          <div className="label mb-2">Valor estimado de esta vivienda ({fmtM2(c.m2_usados)})</div>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Big v={fmtEur(c.valor_mercado)} k="valor de mercado (en uso)" />
            <Big v={fmtEur(c.valor_rehabilitada)} k="rehabilitada a fondo" />
            <Big v={c.alquiler_mes ? `${fmtEur(c.alquiler_mes)}/mes` : "—"} k={c.rentabilidad_bruta_pct ? `alquiler · rentabilidad bruta ${fmtNum(c.rentabilidad_bruta_pct)} %` : "alquiler estimado"} />
            <div className="rounded-xl bg-principal p-3 text-white">
              <div className="text-lg font-semibold tabular-nums">{c.valor_objetivo !== undefined ? fmtEur(c.valor_objetivo) : "—"}</div>
              <div className="text-[11px] leading-tight opacity-80">valor objetivo de compra {c.coste_reforma ? `(tras descontar ${fmtEur(c.coste_reforma)} de reforma)` : "(indica el coste de reforma)"}</div>
            </div>
          </div>
          <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); setAplicada(reforma && Number(reforma) > 0 ? String(Number(reforma)) : ""); setGuardado(false); }}>
            <label className="grid gap-1 text-xs">
              <span className="font-medium text-slate-700">Coste de reforma (€/m²)</span>
              <input className="input w-40 tabular-nums" type="number" min={0} max={5000} step={10} value={reforma} onChange={(e) => setReforma(e.target.value)} placeholder="p. ej. según presupuesto" />
            </label>
            <button className="btn-outline">Calcular</button>
            {can(user, "agent") && (c.valor_mercado || c.valor_rehabilitada) && (
              <button type="button" className="btn-primary" onClick={guardar} disabled={busy}>{guardado ? "Guardado en el expediente" : "Guardar en el expediente"}</button>
            )}
          </form>
          <ErrorBox error={saveErr} />
          <p className="mt-2 text-[11px] text-slate-500">Usa el coste de un presupuesto o de un técnico: Heredai no inventa cifras de reforma. Al guardar se rellenan «Valor potencial», «Coste de rehabilitación» y «Precio estimado».</p>
        </div>
      )}

      {m && (m.avisos?.length || m.fuentes?.length) ? (
        <div className="mt-4 space-y-2 text-[11px] text-slate-500">
          {m.avisos?.map((a) => <p key={a} className="rounded-lg bg-amber-50 px-3 py-2 text-amber-900">{a}</p>)}
          {m.metodo && <p>{m.metodo}</p>}
          <p className="flex flex-wrap gap-x-4 gap-y-1">
            {m.fuentes?.map((f) => <a key={f.url} href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">{f.nombre} <ExternalLink className="h-3 w-3" /></a>)}
            {m.notariado_url && <a href={m.notariado_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline">Contrastar con precios reales de compraventa (Notariado) <ExternalLink className="h-3 w-3" /></a>}
          </p>
        </div>
      ) : null}
    </section>
  );
}

function Big({ v, k }: { v: string; k: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <div className="text-lg font-semibold tabular-nums">{v}</div>
      <div className="text-[11px] leading-tight text-slate-500">{k}</div>
    </div>
  );
}
