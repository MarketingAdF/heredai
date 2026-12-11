"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight } from "lucide-react";
import { HeredaiLogo } from "@/components/Logo";

// Inicio: la casa rehabilitada a todo el ancho. Un círculo de bordes difuminados sigue al
// ratón (o al dedo) y deja ver cómo estaba la misma casa. Debajo, la misma casa cuenta el
// proceso al hacer scroll y la página cierra con dos campos de color y el nombre.
const RADIO = 230; // px

const PASOS = [
  {
    titulo: "La encontramos.",
    texto: "Cruzamos el Catastro, los boletines oficiales y las ortofotos para localizar viviendas que llevan años cerradas.",
  },
  {
    titulo: "Le damos una nueva vida.",
    texto: "Investigamos su situación por vías legítimas y la recuperamos para que vuelva a ser habitable.",
  },
  {
    titulo: "Vuelve al mercado.",
    texto: "Sale de nuevo a la venta o al alquiler, a un precio asequible, para que alguien la viva.",
  },
];

const ACCESOS = [
  { href: "/", label: "Mapa" },
  { href: "/clasificacion", label: "Clasificación" },
  { href: "/herencias", label: "Herencias" },
  { href: "/expedientes", label: "Expedientes" },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export default function InicioPage() {
  const ref = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const escena = useRef<HTMLElement>(null);
  const [activo, setActivo] = useState(false);
  const [paso, setPaso] = useState(0);

  function mover(x: number, y: number) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--x", `${x - r.left}px`);
    el.style.setProperty("--y", `${y - r.top}px`);
  }

  // Entrada escalonada de los bloques marcados con data-reveal.
  useEffect(() => {
    const els = raiz.current?.querySelectorAll<HTMLElement>("[data-reveal]") ?? [];
    const io = new IntersectionObserver(
      (entradas) => entradas.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }),
      { threshold: 0.15 },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // Escena fija: el avance del scroll dentro de la sección pasa la casa de cerrada a recuperada.
  useEffect(() => {
    let raf = 0;
    const calcular = () => {
      raf = 0;
      const sec = escena.current;
      if (!sec) return;
      const r = sec.getBoundingClientRect();
      const fijo = sec.firstElementChild as HTMLElement | null;
      const recorrido = r.height - (fijo?.offsetHeight ?? window.innerHeight);
      const p = recorrido > 0 ? clamp(-r.top / recorrido) : 0;
      sec.style.setProperty("--p", p.toFixed(4));
      sec.style.setProperty("--w", clamp((p - 0.3) / 0.4).toFixed(4));
      setPaso(p < 0.3 ? 0 : p < 0.7 ? 1 : 2);
    };
    const pedir = () => { if (!raf) raf = requestAnimationFrame(calcular); };
    calcular();
    document.addEventListener("scroll", pedir, { capture: true, passive: true });
    window.addEventListener("resize", pedir);
    return () => {
      document.removeEventListener("scroll", pedir, { capture: true });
      window.removeEventListener("resize", pedir);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Centro opaco y borde que se desvanece poco a poco.
  const mascara =
    "radial-gradient(circle var(--r) at var(--x) var(--y), rgba(0,0,0,1) 0%, rgba(0,0,0,0.85) 35%, rgba(0,0,0,0.45) 65%, rgba(0,0,0,0.12) 85%, rgba(0,0,0,0) 100%)";

  return (
    <div ref={raiz} className="bg-areia">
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

      {/* Planteamiento */}
      <section className="mx-auto grid max-w-[1400px] gap-10 px-6 pb-28 pt-20 lg:grid-cols-12 lg:gap-12 lg:px-14 lg:pb-44 lg:pt-36">
        <h2
          data-reveal
          className="text-[clamp(2.1rem,5.6vw,6rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal lg:col-span-8"
        >
          Casas vacías.
          <br />
          Personas sin casa.
        </h2>
        <div className="flex flex-col justify-end gap-8 lg:col-span-4" data-reveal style={{ "--d": "120ms" } as React.CSSProperties}>
          <p className="text-lg leading-relaxed text-slate-900 lg:text-xl">
            En España hay miles de casas cerradas mientras muchas personas no encuentran dónde vivir.
            Heredai busca esas viviendas en desuso para darles una nueva vida y devolverlas al mercado
            a un precio asequible.
          </p>
          <Link
            href="/"
            className="group inline-flex w-fit items-center gap-3 rounded-full bg-principal px-7 py-4 text-base font-medium text-areia transition hover:bg-principal-oscuro active:scale-[0.98]"
          >
            Buscar en el mapa
            <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </section>

      {/* Proceso: la misma casa, de cerrada a recuperada, mientras se hace scroll */}
      <section ref={escena} className="relative h-[260vh] bg-areia" aria-labelledby="proceso">
        <div className="sticky top-0 grid h-[calc(100dvh-3.5rem)] grid-rows-[auto_1fr] gap-6 px-6 py-8 lg:h-[100dvh] lg:grid-cols-12 lg:grid-rows-1 lg:gap-12 lg:px-14 lg:py-14">
          <div className="flex flex-col justify-between lg:col-span-5">
            <h2 id="proceso" className="text-[clamp(2rem,4vw,3.75rem)] font-semibold leading-none tracking-[-0.035em] text-principal">
              De casa cerrada a hogar
            </h2>
            <ol className="mt-6 grid gap-6 lg:mt-0 lg:gap-10">
              {PASOS.map((p, i) => (
                <li
                  key={p.titulo}
                  className={
                    "transition-all duration-500 " +
                    (i === paso ? "opacity-100" : "hidden opacity-25 lg:block") +
                    (i === paso ? " lg:translate-x-0" : " lg:-translate-x-2")
                  }
                >
                  <div className="text-2xl font-semibold tracking-tight text-slate-900 lg:text-[2rem]">{p.titulo}</div>
                  <p className="mt-2 max-w-md text-base leading-relaxed text-slate-900 lg:text-lg">{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className="relative min-h-0 overflow-hidden bg-bege lg:col-span-7">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inicio/despues.webp"
              alt="La vivienda, recuperada"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ transform: "scale(calc(1.12 - var(--p, 0) * 0.12))" }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inicio/antes.jpg"
              alt="La vivienda, cerrada"
              className="absolute inset-0 h-full w-full object-cover"
              style={{
                transform: "scale(calc(1.12 - var(--p, 0) * 0.12))",
                clipPath: "inset(0 0 0 calc(var(--w, 0) * 100%))",
              }}
            />
            <div
              aria-hidden
              className="absolute inset-y-0 w-1 bg-areia"
              style={{ left: "calc(var(--w, 0) * 100%)", opacity: "calc(min(var(--w, 0), 1 - var(--w, 0)) * 20)" }}
            />
            <div className="absolute bottom-0 left-0 bg-principal px-4 py-2 text-sm font-medium text-areia">
              {paso === 0 ? "En desuso" : paso === 1 ? "En recuperación" : "Habitada de nuevo"}
            </div>
          </div>
        </div>
      </section>

      {/* Prioridad: primer hogar */}
      <section className="bg-principal text-areia" aria-labelledby="primer-hogar">
        <div className="mx-auto grid max-w-[1400px] items-center gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-16 lg:px-14 lg:py-40">
          <div className="relative aspect-[4/5] overflow-hidden lg:col-span-5" data-reveal>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inicio/despues.webp"
              alt="La puerta de entrada de la vivienda recuperada"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ objectPosition: "50% 70%", transform: "scale(2.1)", transformOrigin: "50% 72%" }}
            />
          </div>
          <div className="lg:col-span-7">
            <h2
              id="primer-hogar"
              data-reveal
              className="text-[clamp(2.75rem,6.5vw,6rem)] font-semibold leading-[0.95] tracking-[-0.04em]"
            >
              Primero, el primer hogar.
            </h2>
            <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="mt-8 max-w-xl text-lg leading-relaxed text-areia lg:text-xl">
              Priorizamos que estas viviendas lleguen a personas que buscan su primer hogar. Una casa
              recuperada cobra todo su sentido cuando alguien empieza a vivir en ella.
            </p>
          </div>
        </div>
      </section>

      {/* Origen y cierre */}
      <section className="bg-verde text-areia" aria-labelledby="origen">
        <div className="mx-auto max-w-[1400px] px-6 pb-12 pt-24 lg:px-14 lg:pb-16 lg:pt-40">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
            <h2 id="origen" data-reveal className="text-[clamp(2.25rem,4.5vw,4rem)] font-semibold leading-none tracking-[-0.035em] text-bege lg:col-span-5">
              Por qué existe Heredai
            </h2>
            <blockquote data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="text-2xl font-medium leading-snug tracking-tight lg:col-span-7 lg:text-[2.25rem]">
              La idea nació con la falta de vivienda: si faltan casas, ninguna de las que ya están
              construidas debería quedarse en desuso.
            </blockquote>
          </div>

          <nav aria-label="Accesos" className="mt-24 flex flex-wrap gap-x-10 gap-y-4 lg:mt-36" data-reveal>
            {ACCESOS.map((a) => (
              <Link key={a.href} href={a.href} className="group inline-flex items-center gap-2 text-xl font-medium text-areia transition hover:text-bege lg:text-2xl">
                {a.label}
                <ArrowRight className="h-5 w-5 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
              </Link>
            ))}
          </nav>

          <HeredaiLogo className="mt-12 h-auto w-full text-areia lg:mt-16" title="Heredai" />
        </div>
      </section>
    </div>
  );
}
