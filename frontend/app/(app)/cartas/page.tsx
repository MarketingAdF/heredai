"use client";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { Download, Printer } from "lucide-react";
import { useApi } from "@/lib/hooks";
import type { CaseSummary } from "@/lib/types";
import { ErrorBox, Notice, PageHeader, Spinner } from "@/components/ui";
import { CONTACTO_EMAIL } from "@/components/home/ContactForm";

type Mun = { id: string; ine_code: string; name: string; province_name: string };
type Tipo = "carta" | "tarjeta" | "ayuntamiento";
type Remitente = { nombre: string; email: string; telefono: string };

const TIPOS: { id: Tipo; label: string; ayuda: string }[] = [
  { id: "carta", label: "Carta al propietario", ayuda: "Una carta por vivienda, dirigida a la dirección (no a una persona). Para el buzón o por correo postal." },
  { id: "tarjeta", label: "Tarjeta para el buzón", ayuda: "Cuatro tarjetas por folio: más barato de imprimir y repartir." },
  { id: "ayuntamiento", label: "Carta al ayuntamiento", ayuda: "Propuesta de colaboración con el listado de viviendas del municipio y un modelo de carta para que el ayuntamiento escriba a los propietarios." },
];

const NIVEL: Record<string, string> = { indicios_altos: "Altos", indicios_medios: "Medios", indicios_bajos: "Bajos" };

/** «CL PLATA 2 24008 LEON (LEÓN)» → «CL PLATA 2» (el municipio ya va aparte). */
function calle(a: string | null) {
  return (a ?? "").replace(/\s+\d{5}\s.*$/, "").trim();
}

function hoy() {
  return new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
}

function useRemitente(): [Remitente, (r: Remitente) => void] {
  const [r, setR] = useState<Remitente>({ nombre: "Heredai", email: CONTACTO_EMAIL, telefono: "" });
  useEffect(() => {
    try {
      const s = localStorage.getItem("heredai.remitente");
      if (s) setR(JSON.parse(s));
    } catch {}
  }, []);
  return [r, (v) => { setR(v); localStorage.setItem("heredai.remitente", JSON.stringify(v)); }];
}

/** Cartas y tarjetas imprimibles. No se envía nada solo: una persona las revisa, imprime y reparte. */
export default function CartasPage() {
  const muns = useApi<Mun[]>("/municipalities?active=true&limit=100");
  const [ine, setIne] = useState("");
  const [tipo, setTipo] = useState<Tipo>("carta");
  const [soloSinContacto, setSoloSinContacto] = useState(true);
  const [rem, setRem] = useRemitente();
  const [origen, setOrigen] = useState("");
  const [qrs, setQrs] = useState<Record<string, string>>({});
  const [quitar, setQuitar] = useState<Set<string>>(new Set());

  useEffect(() => setOrigen(window.location.origin), []);
  useEffect(() => {
    if (!ine && muns.data?.length) setIne(muns.data[0].ine_code);
  }, [muns.data, ine]);

  const path = ine ? `/cases?municipality=${ine}&limit=500&sort=abandono${soloSinContacto ? "&contact_known=false" : ""}` : null;
  const cases = useApi<{ total: number; items: CaseSummary[] }>(path, [path]);
  const mun = muns.data?.find((m) => m.ine_code === ine);
  const lista = useMemo(() => (cases.data?.items ?? []).filter((c) => c.address), [cases.data]);
  const elegidos = lista.filter((c) => !quitar.has(c.id));

  const enlace = (code?: string) => `${origen}/propietarios${code ? `?ref=${encodeURIComponent(code)}` : ""}`;

  // Códigos QR (se generan en el navegador; no se envía nada fuera).
  useEffect(() => {
    if (!origen) return;
    let vivo = true;
    const objetivos = tipo === "ayuntamiento" ? [] : elegidos.map((c) => c.code);
    Promise.all(objetivos.map(async (code) => [code, await QRCode.toDataURL(enlace(code), { margin: 0, width: 240, color: { dark: "#4a261c", light: "#ffffff" } })] as const)).then((pares) => {
      if (vivo) setQrs(Object.fromEntries(pares));
    });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [origen, tipo, elegidos.map((c) => c.code).join(",")]);

  function csv() {
    const filas = [["Referencia catastral", "Dirección", "Municipio", "Año de construcción", "Indicios de desuso", "Código Heredai"]];
    for (const c of elegidos) filas.push([c.cadastral_ref ?? "", c.address ?? "", c.municipality ?? "", c.year_built ? String(c.year_built) : "", NIVEL[c.scores.abandonment_level ?? ""] ?? "", c.code]);
    const texto = "﻿" + filas.map((f) => f.map((x) => `"${x.replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([texto], { type: "text/csv;charset=utf-8" }));
    a.download = `viviendas-desuso-${(mun?.name ?? ine).toLowerCase().replace(/\s+/g, "-")}.csv`;
    a.click();
  }

  const campo = "input";
  return (
    <>
      <div className="no-imprimir">
        <PageHeader
          title="Cartas"
          subtitle="Llegar al propietario sin buscar sus datos: cartas a la dirección de la vivienda y propuestas a ayuntamientos. Gratis: solo cuesta imprimir."
          actions={
            <div className="flex gap-2">
              {tipo === "ayuntamiento" && (
                <button className="btn-outline" onClick={csv} disabled={!elegidos.length}><Download className="h-4 w-4" /> Listado CSV</button>
              )}
              <button className="btn-primary" onClick={() => window.print()} disabled={!elegidos.length}><Printer className="h-4 w-4" /> Imprimir o guardar PDF</button>
            </div>
          }
        />
        <ErrorBox error={muns.error || cases.error} />
        <div className="panel mb-4 grid gap-4 p-4 lg:grid-cols-3">
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Municipio</span>
            <select className={campo} value={ine} onChange={(e) => { setIne(e.target.value); setQuitar(new Set()); }}>
              {muns.data?.map((m) => <option key={m.ine_code} value={m.ine_code}>{m.name} ({m.province_name})</option>)}
            </select>
          </label>
          <div className="grid gap-1.5 text-sm lg:col-span-2">
            <span className="font-medium">Qué preparar</span>
            <div className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1">
              {TIPOS.map((t) => (
                <button key={t.id} onClick={() => setTipo(t.id)} className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium transition ${tipo === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600"}`}>{t.label}</button>
              ))}
            </div>
            <span className="text-xs text-slate-500">{TIPOS.find((t) => t.id === tipo)?.ayuda}</span>
          </div>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Firma</span><input className={campo} value={rem.nombre} onChange={(e) => setRem({ ...rem, nombre: e.target.value })} /></label>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Correo de respuesta</span><input className={campo} value={rem.email} onChange={(e) => setRem({ ...rem, email: e.target.value })} /></label>
          <label className="grid gap-1.5 text-sm"><span className="font-medium">Teléfono <span className="font-normal text-slate-500">(opcional)</span></span><input className={campo} value={rem.telefono} onChange={(e) => setRem({ ...rem, telefono: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm lg:col-span-3">
            <input type="checkbox" checked={soloSinContacto} onChange={(e) => setSoloSinContacto(e.target.checked)} />
            Solo viviendas sin contacto conocido
          </label>
        </div>
        <Notice tone="info">
          Las cartas van dirigidas a la dirección, no a una persona: no se consultan ni se guardan datos personales. Revísalas antes de imprimir; nada se envía solo.
          El código QR lleva a la página pública <b>/propietarios</b> con la referencia del expediente ya puesta.
        </Notice>
        <div className="panel my-4 p-4">
          <div className="mb-2 flex items-center justify-between text-sm">
            <span className="font-medium">{cases.loading ? "Cargando…" : `${elegidos.length} de ${lista.length} viviendas seleccionadas`}</span>
            {quitar.size > 0 && <button className="text-xs underline" onClick={() => setQuitar(new Set())}>Volver a marcar todas</button>}
          </div>
          {cases.loading && <Spinner className="h-5 w-5" />}
          <div className="grid max-h-60 gap-1 overflow-auto text-sm sm:grid-cols-2">
            {lista.map((c) => (
              <label key={c.id} className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-slate-50">
                <input type="checkbox" checked={!quitar.has(c.id)} onChange={(e) => { const s = new Set(quitar); if (e.target.checked) s.delete(c.id); else s.add(c.id); setQuitar(s); }} />
                <span className="truncate">{c.address}</span>
                <span className="ml-auto shrink-0 text-xs text-slate-500">{c.code}</span>
              </label>
            ))}
          </div>
        </div>
        <h2 className="mb-2 text-sm font-semibold text-slate-600">Vista previa</h2>
      </div>

      <div className="zona-impresion">
        {tipo === "carta" && elegidos.map((c) => <CartaPropietario key={c.id} c={c} rem={rem} qr={qrs[c.code]} url={enlace(c.code)} />)}
        {tipo === "tarjeta" && chunk(elegidos, 4).map((g, i) => (
          <div key={i} className="hoja grid grid-cols-2 grid-rows-2 gap-0">
            {g.map((c) => <Tarjeta key={c.id} c={c} rem={rem} qr={qrs[c.code]} url={enlace(c.code)} />)}
          </div>
        ))}
        {tipo === "ayuntamiento" && mun && <CartaAyuntamiento mun={mun} casos={elegidos} rem={rem} url={enlace()} />}
      </div>
    </>
  );
}

function chunk<T>(a: T[], n: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n));
  return out;
}

function Contacto({ rem, url, code }: { rem: Remitente; url: string; code?: string }) {
  return (
    <p>
      Entre en <b className="break-all">{url.replace(/^https?:\/\//, "").replace(/\?.*$/, "")}</b>{code && <> (referencia <b>{code}</b>)</>}, escriba a <b>{rem.email}</b>
      {rem.telefono && <> o llame al <b>{rem.telefono}</b></>}.
    </p>
  );
}

function CartaPropietario({ c, rem, qr, url }: { c: CaseSummary; rem: Remitente; qr?: string; url: string }) {
  return (
    <article className="hoja carta">
      <header className="flex items-start justify-between">
        <div className="text-2xl font-semibold tracking-tight text-[#4a261c]">Heredai</div>
        <div className="text-right text-sm">{c.municipality}, {hoy()}</div>
      </header>
      <div className="mt-12 text-[15px] leading-snug">
        <div>A la atención de la persona propietaria</div>
        <div className="font-semibold">{calle(c.address)}</div>
        <div>{c.municipality}{c.province && c.province !== c.municipality ? ` (${c.province})` : ""}</div>
      </div>
      <h1 className="mt-10 text-xl font-semibold">Sobre su vivienda de {calle(c.address)}</h1>
      <div className="mt-5 space-y-4 text-[15px] leading-relaxed">
        <p>Le escribimos porque esta vivienda parece llevar un tiempo sin uso. Puede que nos equivoquemos: si es así, disculpe la molestia y no tiene que hacer nada.</p>
        <p>Si es suya, o forma parte de una herencia, y le gustaría darle una salida, podemos ayudarle sin compromiso: aclarar la situación de los papeles, comparar si le compensa más arreglarla, venderla o alquilarla, y coordinar los trámites y la obra gastando lo justo.</p>
        <p>Muchas casas se quedan cerradas no por falta de ganas, sino porque nadie sabe por dónde empezar. Ese primer paso es el que queremos ponerle fácil.</p>
      </div>
      <div className="mt-8 flex items-center gap-6 rounded-xl bg-[#edebe4] p-5 text-[14px] leading-relaxed">
        {qr && <img src={qr} alt="" className="h-28 w-28 shrink-0" />}
        <div>
          <p className="mb-1 font-semibold">Para hablar con nosotros</p>
          <Contacto rem={rem} url={url} code={c.code} />
        </div>
      </div>
      <p className="mt-8 text-[15px]">Un saludo,</p>
      <p className="mt-1 text-[15px] font-semibold">{rem.nombre}</p>
      <footer className="mt-auto pt-8 text-[11px] leading-snug text-slate-600">
        Esta carta se dirige a la dirección de la vivienda, no a una persona concreta: no hemos consultado ni guardado sus datos personales.
        Si no desea recibir más cartas sobre esta vivienda, indíquelo con la referencia {c.code} y no volveremos a escribir.
      </footer>
    </article>
  );
}

function Tarjeta({ c, rem, qr, url }: { c: CaseSummary; rem: Remitente; qr?: string; url: string }) {
  return (
    <div className="tarjeta flex flex-col p-[9mm]">
      <div className="text-lg font-semibold text-[#4a261c]">Heredai</div>
      <div className="mt-1 text-[10px] text-slate-600">{calle(c.address)}, {c.municipality}</div>
      <div className="mt-5 text-[24px] font-semibold leading-tight tracking-tight">¿Esta casa es suya y lleva tiempo cerrada?</div>
      <p className="mt-3 text-[13px] leading-snug">Le ayudamos a darle una salida sin compromiso: papeles, arreglo, venta o alquiler, gastando lo justo.</p>
      <div className="mt-auto flex items-end gap-3">
        {qr && <img src={qr} alt="" className="h-24 w-24" />}
        <div className="text-[10px] leading-snug">
          Ref. <b>{c.code}</b><br />{rem.email}{rem.telefono && <><br />{rem.telefono}</>}
        </div>
      </div>
      <div className="mt-2 text-[8px] leading-tight text-slate-500">Dirigida a la dirección, no a una persona. Sin datos personales. Si no desea más avisos, indíquelo con la referencia.</div>
    </div>
  );
}

function CartaAyuntamiento({ mun, casos, rem, url }: { mun: Mun; casos: CaseSummary[]; rem: Remitente; url: string }) {
  const altos = casos.filter((c) => c.scores.abandonment_level === "indicios_altos").length;
  return (
    <>
      <article className="hoja carta">
        <header className="flex items-start justify-between">
          <div className="text-2xl font-semibold tracking-tight text-[#4a261c]">Heredai</div>
          <div className="text-right text-sm">{hoy()}</div>
        </header>
        <div className="mt-12 text-[15px] leading-snug">
          <div>Ayuntamiento de {mun.name}</div>
          <div>Alcaldía · Concejalía de Vivienda y Urbanismo</div>
        </div>
        <h1 className="mt-10 text-xl font-semibold">Propuesta de colaboración para recuperar viviendas en desuso en {mun.name}</h1>
        <div className="mt-5 space-y-4 text-[15px] leading-relaxed">
          <p>Con datos públicos (Catastro y ortofotos del PNOA) hemos localizado en {mun.name} <b>{casos.length} viviendas con indicios de desuso</b>{altos ? <>, {altos} de ellas con indicios altos</> : null}. Adjuntamos el listado con su referencia catastral y dirección.</p>
          <p>No conocemos ni buscamos a sus propietarios. El Ayuntamiento sí puede llegar a ellos con los medios que ya tiene. Por eso proponemos que sea el propio Ayuntamiento quien les envíe una carta informativa, como la del modelo adjunto, ofreciendo ayuda para que esas casas vuelvan a estar habitadas. El Ayuntamiento no tendría que cedernos ningún dato: quien quiera, nos escribirá por su cuenta.</p>
          <p>Para el municipio supone menos viviendas deteriorándose, más vivienda disponible y más vecinos. Para nosotros, la oportunidad de ayudar con un problema que nos afecta a todos. Nos encantaría comentarlo en una reunión.</p>
        </div>
        <div className="mt-8 rounded-xl bg-[#edebe4] p-5 text-[14px] leading-relaxed">
          <p className="mb-1 font-semibold">Contacto</p>
          <p>{rem.email}{rem.telefono && <> · {rem.telefono}</>}</p>
        </div>
        <p className="mt-8 text-[15px]">Atentamente,</p>
        <p className="mt-1 text-[15px] font-semibold">{rem.nombre}</p>
        <footer className="mt-auto pt-8 text-[11px] leading-snug text-slate-600">
          Anexos: 1) Listado de viviendas con indicios de desuso. 2) Modelo de carta del Ayuntamiento a las personas propietarias.
          Los indicios proceden de datos públicos y no prueban por sí solos que una vivienda esté vacía.
        </footer>
      </article>

      <article className="hoja">
        <h2 className="text-lg font-semibold">Anexo 1 · Viviendas con indicios de desuso en {mun.name}</h2>
        <table className="mt-4 w-full text-[11px]">
          <thead>
            <tr className="text-left"><th className="py-1 pr-2">Referencia catastral</th><th className="pr-2">Dirección</th><th className="pr-2">Año</th><th>Indicios</th></tr>
          </thead>
          <tbody>
            {casos.map((c) => (
              <tr key={c.id} className="align-top odd:bg-[#f4f2ec]">
                <td className="py-1 pr-2 font-mono">{c.cadastral_ref}</td>
                <td className="pr-2">{calle(c.address)}</td>
                <td className="pr-2">{c.year_built ?? "—"}</td>
                <td>{NIVEL[c.scores.abandonment_level ?? ""] ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </article>

      <article className="hoja carta">
        <h2 className="text-lg font-semibold">Anexo 2 · Modelo de carta del Ayuntamiento a las personas propietarias</h2>
        <div className="mt-6 space-y-4 rounded-xl p-6 text-[15px] leading-relaxed ring-1 ring-slate-300">
          <p>[Membrete del Ayuntamiento de {mun.name}]</p>
          <p>Estimado/a vecino/a:</p>
          <p>Según los datos municipales, figura usted como titular de la vivienda situada en [dirección]. Si esa vivienda lleva un tiempo sin uso y le gustaría darle una salida (arreglarla, venderla o alquilarla), existen entidades que pueden ayudarle sin compromiso.</p>
          <p>Una de ellas es Heredai, que colabora con este Ayuntamiento para que las viviendas en desuso vuelvan a estar habitadas. Si le interesa, puede contactar directamente en {url.replace(/^https?:\/\//, "")} o en {rem.email}{rem.telefono ? ` / ${rem.telefono}` : ""}.</p>
          <p>El Ayuntamiento no ha facilitado sus datos a ninguna entidad. Contactar es completamente voluntario.</p>
          <p>Atentamente,<br />[Firma]</p>
        </div>
      </article>
    </>
  );
}
