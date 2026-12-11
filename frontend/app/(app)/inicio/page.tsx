"use client";
import { useRef, useState } from "react";
import { HeartHandshake, Home, Search } from "lucide-react";

// Inicio: la casa rehabilitada a todo el ancho. Un círculo de bordes difuminados sigue al
// ratón (o al dedo) y deja ver cómo estaba la misma casa.
const RADIO = 230; // px

export default function InicioPage() {
  const ref = useRef<HTMLDivElement>(null);
  const [activo, setActivo] = useState(false);

  function mover(x: number, y: number) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--x", `${x - r.left}px`);
    el.style.setProperty("--y", `${y - r.top}px`);
  }

  // Centro opaco y borde que se desvanece poco a poco.
  const mascara =
    "radial-gradient(circle var(--r) at var(--x) var(--y), rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 35%, rgba(0,0,0,0.45) 65%, rgba(0,0,0,0.12) 85%, rgba(0,0,0,0) 100%)";

  return (
    <div>
      <div
        ref={ref}
        className="relative h-[62vh] min-h-[380px] w-full touch-pan-y select-none overflow-hidden bg-slate-200 lg:h-[82vh]"
        style={{ "--x": "50%", "--y": "50%", "--r": activo ? `${RADIO}px` : "0px", transition: "--r 600ms ease-out" } as React.CSSProperties}
        onPointerEnter={(e) => { mover(e.clientX, e.clientY); setActivo(true); }}
        onPointerMove={(e) => mover(e.clientX, e.clientY)}
        onPointerLeave={() => setActivo(false)}
        onPointerDown={(e) => { mover(e.clientX, e.clientY); setActivo(true); }}
        onPointerUp={(e) => { if (e.pointerType !== "mouse") setActivo(false); }}
        onPointerCancel={() => setActivo(false)}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/inicio/despues.webp" alt="Vivienda rehabilitada" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/inicio/antes.jpg"
          alt="La misma vivienda en desuso"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          style={{ maskImage: mascara, WebkitMaskImage: mascara }}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-principal/80 via-principal/25 to-transparent px-6 pb-8 pt-32 lg:px-14 lg:pb-14">
          <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-areia lg:text-6xl">Tu futuro hogar ya existe</h1>
        </div>
      </div>

      <section className="mx-auto max-w-6xl px-6 py-14 lg:px-14 lg:py-20">
        <p className="max-w-3xl text-xl leading-relaxed text-slate-800 lg:text-2xl">
          En España hay miles de casas cerradas mientras muchas personas no encuentran dónde vivir.
          Heredai busca esas viviendas en desuso para darles una nueva vida y devolverlas al mercado
          a un precio asequible.
        </p>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          <div className="panel p-6">
            <Search className="h-6 w-6 text-principal" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Las encontramos</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Localizamos viviendas en desuso con datos públicos —Catastro, boletines oficiales,
              ortofotos— e investigamos su situación por vías legítimas.
            </p>
          </div>
          <div className="panel p-6">
            <Home className="h-6 w-6 text-principal" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Les damos una nueva vida</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Las recuperamos y las sacamos de nuevo al mercado de forma barata, para que una casa
              construida vuelva a ser un hogar.
            </p>
          </div>
          <div className="panel p-6">
            <HeartHandshake className="h-6 w-6 text-principal" />
            <h2 className="mt-4 text-lg font-semibold text-slate-900">Primero, el primer hogar</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Priorizamos que estas viviendas lleguen a personas que buscan su primer hogar.
            </p>
          </div>
        </div>

        <div className="mt-12 rounded-3xl bg-verde px-7 py-8 text-areia lg:px-10 lg:py-10">
          <div className="text-[11px] font-medium uppercase tracking-wide text-bege">Por qué nace Heredai</div>
          <p className="mt-3 max-w-3xl text-lg leading-relaxed lg:text-xl">
            La idea surgió con la falta de vivienda: si faltan casas, ninguna de las que ya están
            construidas debería quedarse en desuso.
          </p>
        </div>
      </section>
    </div>
  );
}
