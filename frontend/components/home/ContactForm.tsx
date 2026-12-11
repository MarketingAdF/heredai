"use client";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, Home, KeyRound } from "lucide-react";

export const CONTACTO_EMAIL = "omarboucher9@gmail.com";

export type Perfil = "propietario" | "ayuntamiento" | "busco";

const PERFILES: { id: Perfil; label: string; icono: React.ReactNode; ayuda: string; asunto: string }[] = [
  { id: "propietario", label: "Tengo una vivienda", icono: <KeyRound className="h-4 w-4" />, ayuda: "Cuéntanos dónde está y en qué situación se encuentra: herencia, reformas pendientes, años cerrada…", asunto: "Tengo una vivienda en desuso" },
  { id: "ayuntamiento", label: "Soy un ayuntamiento", icono: <Building2 className="h-4 w-4" />, ayuda: "Dinos qué municipio representas y qué te gustaría activar: censo de viviendas en desuso, rehabilitación, vivienda asequible…", asunto: "Colaboración con un ayuntamiento" },
  { id: "busco", label: "Busco hogar", icono: <Home className="h-4 w-4" />, ayuda: "Dinos en qué zona buscas y qué necesitas. Te avisaremos cuando haya una vivienda recuperada que encaje.", asunto: "Busco hogar" },
];

/**
 * Formulario de contacto. No guarda datos en Heredai: abre el correo de quien escribe con el
 * mensaje ya preparado para el despacho, así nada se envía sin que la persona lo vea y lo mande.
 */
export default function ContactForm() {
  const [perfil, setPerfil] = useState<Perfil>("propietario");
  const [f, setF] = useState({ nombre: "", email: "", telefono: "", municipio: "", referencia: "", mensaje: "", acepto: false });
  const [abierto, setAbierto] = useState(false);

  // Los botones «Cuéntanos tu caso» de la página llevan aquí con el perfil ya elegido (#contacto-propietario…).
  useEffect(() => {
    const leer = () => {
      const m = window.location.hash.match(/^#contacto-(propietario|ayuntamiento|busco)$/);
      if (m) setPerfil(m[1] as Perfil);
      // Desde las cartas: /propietarios?ref=EXP-…&perfil=…
      const q = new URLSearchParams(window.location.search);
      const p = q.get("perfil");
      if (p === "propietario" || p === "ayuntamiento" || p === "busco") setPerfil(p);
      const ref = q.get("ref");
      if (ref) {
        setPerfil("propietario");
        setF((v) => ({ ...v, referencia: ref.slice(0, 40) }));
      }
    };
    leer();
    window.addEventListener("hashchange", leer);
    return () => window.removeEventListener("hashchange", leer);
  }, []);

  const actual = PERFILES.find((p) => p.id === perfil)!;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.type === "checkbox" ? (e.target as HTMLInputElement).checked : e.target.value });

  function enviar(e: React.FormEvent) {
    e.preventDefault();
    const cuerpo = [
      `Perfil: ${actual.label}`,
      `Nombre: ${f.nombre}`,
      `Correo: ${f.email}`,
      f.telefono ? `Teléfono: ${f.telefono}` : null,
      f.municipio ? `Municipio: ${f.municipio}` : null,
      perfil === "propietario" && f.referencia ? `Referencia: ${f.referencia}` : null,
      "",
      f.mensaje,
    ].filter((x): x is string => typeof x === "string").join("\n");
    const url = `mailto:${CONTACTO_EMAIL}?subject=${encodeURIComponent(`Heredai · ${actual.asunto}`)}&body=${encodeURIComponent(cuerpo)}`;
    window.location.href = url;
    setAbierto(true);
  }

  const campo = "w-full rounded-2xl bg-white px-4 py-3.5 text-base text-slate-900 outline-none ring-1 ring-black/5 transition placeholder:text-slate-400 focus:ring-2 focus:ring-principal";

  return (
    <form onSubmit={enviar} className="grid gap-5">
      <fieldset>
        <legend className="mb-3 text-base font-medium text-slate-900">¿Quién nos escribe?</legend>
        <div className="grid grid-cols-1 gap-1 rounded-3xl bg-white p-1 ring-1 ring-black/5 lg:grid-cols-3 lg:rounded-full">
          {PERFILES.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={perfil === p.id}
              onClick={() => setPerfil(p.id)}
              className={
                "flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-medium transition active:scale-[0.98] " +
                (perfil === p.id ? "bg-principal text-areia" : "text-slate-700 hover:bg-areia")
              }
            >
              {p.icono} {p.label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-base leading-relaxed text-slate-700">{actual.ayuda}</p>
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5"><span className="text-sm font-medium text-slate-900">Nombre</span><input className={campo} required value={f.nombre} onChange={set("nombre")} autoComplete="name" /></label>
        <label className="grid gap-1.5"><span className="text-sm font-medium text-slate-900">Correo electrónico</span><input className={campo} type="email" required value={f.email} onChange={set("email")} autoComplete="email" /></label>
        <label className="grid gap-1.5"><span className="text-sm font-medium text-slate-900">Teléfono <span className="font-normal text-slate-500">(opcional)</span></span><input className={campo} type="tel" value={f.telefono} onChange={set("telefono")} autoComplete="tel" /></label>
        <label className="grid gap-1.5"><span className="text-sm font-medium text-slate-900">{perfil === "ayuntamiento" ? "Ayuntamiento" : perfil === "busco" ? "¿Dónde buscas?" : "¿Dónde está la vivienda?"}</span><input className={campo} value={f.municipio} onChange={set("municipio")} /></label>
      </div>
      {perfil === "propietario" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid gap-1.5">
            <span className="text-sm font-medium text-slate-900">Referencia de la carta o catastral <span className="font-normal text-slate-500">(si la tienes)</span></span>
            <input className={campo} value={f.referencia} onChange={set("referencia")} placeholder="EXP-2026-000123 o 20 caracteres del Catastro" />
          </label>
          <p className="self-end rounded-2xl bg-white/70 p-4 text-sm leading-relaxed text-slate-700">
            Para ir más rápido, puedes pedir gratis tu certificado catastral en la{" "}
            <a href="https://www.sedecatastro.gob.es/" target="_blank" rel="noreferrer" className="underline">Sede Electrónica del Catastro</a>{" "}
            con Cl@ve o certificado digital y adjuntarlo al correo que se abrirá.
          </p>
        </div>
      )}
      <label className="grid gap-1.5"><span className="text-sm font-medium text-slate-900">Mensaje</span><textarea className={campo + " min-h-32"} required value={f.mensaje} onChange={set("mensaje")} /></label>
      <label className="flex items-start gap-3 text-sm leading-relaxed text-slate-700">
        <input type="checkbox" required checked={f.acepto} onChange={set("acepto")} className="mt-1 h-4 w-4 accent-[#4a261c]" />
        <span>He leído la <a href="/legal/privacidad" className="underline">política de privacidad</a> y acepto que usen estos datos para responder a mi consulta.</span>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button className="group inline-flex items-center gap-3 rounded-full bg-principal px-7 py-4 text-base font-medium text-areia transition hover:bg-principal-oscuro active:scale-[0.98]">
          Enviar mensaje <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
        </button>
        <span className="text-sm text-slate-600">
          {abierto ? `Se ha abierto tu correo con el mensaje preparado. Si no se abre, escríbenos a ${CONTACTO_EMAIL}.` : "Se abrirá tu correo con el mensaje listo para enviar."}
        </span>
      </div>
    </form>
  );
}
