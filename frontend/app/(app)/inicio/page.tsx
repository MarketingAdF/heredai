"use client";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Hand, MousePointer2 } from "lucide-react";
import { HeredaiLogo } from "@/components/Logo";
import { useApi } from "@/lib/hooks";
import BeforeAfter from "@/components/home/BeforeAfter";
import ContactForm, { CONTACTO_EMAIL } from "@/components/home/ContactForm";
import type { Ciudad } from "@/components/home/Spain3D";

const Spain3D = dynamic(() => import("@/components/home/Spain3D"), { ssr: false });

// Inicio: la casa rehabilitada a todo el ancho. Un círculo de bordes difuminados sigue al
// ratón (o al dedo) y deja ver cómo estaba la misma casa. Debajo, la misma casa cuenta el
// proceso al hacer scroll y la página cierra con dos campos de color y el nombre.

const PASOS = [
  {
    titulo: "La encontramos.",
    texto: "Cruzamos Catastro, boletines oficiales y ortofotos para dar con casas que llevan años con la persiana bajada.",
  },
  {
    titulo: "Le damos una nueva vida.",
    texto: "Aclaramos su situación con quien corresponde y por las vías legítimas. Sin atajos: cada paso, documentado.",
  },
  {
    titulo: "Vuelve al mercado.",
    texto: "Sale de nuevo a la venta o al alquiler a un precio asequible, para que vuelva a tener quien la viva.",
  },
];

const COLUMNAS = [
  {
    titulo: "Plataforma",
    enlaces: [
      { href: "/", label: "Mapa" },
      { href: "/clasificacion", label: "Clasificación" },
      { href: "/herencias", label: "Herencias" },
      { href: "/expedientes", label: "Expedientes" },
    ],
  },
  {
    titulo: "Legal",
    enlaces: [
      { href: "/legal/aviso-legal", label: "Aviso legal" },
      { href: "/legal/privacidad", label: "Privacidad" },
      { href: "/legal/cookies", label: "Cookies" },
    ],
  },
];

const CIFRAS = [
  { valor: "943.924", texto: "viviendas con un consumo eléctrico muy bajo", fuente: "INE, Censo 2021" },
  { valor: "514.303", texto: "vacías y, además, deterioradas", fuente: "INE, Censo 2011" },
  { valor: "151.431", texto: "vacías en mal estado o en ruina", fuente: "INE, Censo 2011" },
  { valor: "≈ 55.000", texto: "renuncias a herencias cada año, un 46 % más que en 2015", fuente: "Consejo General del Notariado" },
];

const PROPIETARIO = [
  { titulo: "Ponemos orden", texto: "Titularidad, herencia, cargas y estado: sabrás en qué punto está tu casa antes de decidir." },
  { titulo: "Números claros", texto: "Comparamos arreglar, vender o alquilar para que elijas lo que más rinde y gastes lo justo." },
  { titulo: "Sin cargar con todo", texto: "Coordinamos los trámites y la obra con profesionales, para que la casa vuelva a estar viva." },
];

const clamp = (n: number) => Math.min(1, Math.max(0, n));

export default function InicioPage() {
  const ref = useRef<HTMLDivElement>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const escena = useRef<HTMLElement>(null);
  const [tocado, setTocado] = useState(false);
  const objetivo = useRef({ x: 0, y: 0, r: 0, dentro: false });
  const cierre = useRef<number | undefined>(undefined);
  const [paso, setPaso] = useState(0);
  const analitica = useApi<{ ciudades: Ciudad[] }>("/analytics/cities");
  const ciudades = analitica.data?.ciudades ?? [];

  function apuntar(x: number, y: number) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    window.clearTimeout(cierre.current);
    Object.assign(objetivo.current, { x: x - r.left, y: y - r.top, dentro: true });
    if (!tocado) setTocado(true);
  }
  function soltar() {
    window.clearTimeout(cierre.current);
    Object.assign(objetivo.current, { dentro: false, r: 0 });
  }
  // Con el dedo, la lupa se queda abierta un momento al levantarlo para poder ver el «antes».
  function soltarTactil() {
    window.clearTimeout(cierre.current);
    cierre.current = window.setTimeout(soltar, 1800);
  }

  // Lupa del «antes»: sigue al puntero con algo de inercia y crece si se mueve rápido.
  // Al entrar en la página se abre sola una vez para enseñar que la casa tiene otra cara.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reducir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Tamaño adaptable: en el móvil la lupa ocupa más proporción de la pantalla y crece menos con la velocidad.
    const movil = () => el.clientWidth < 640;
    const base = () => {
      const lado = Math.min(el.clientWidth, el.clientHeight);
      return movil() ? Math.max(110, lado * 0.42) : Math.max(150, lado * 0.3);
    };
    const w = el.clientWidth;
    const h = el.clientHeight;
    const act = { x: w * 0.5, y: h * 0.45, r: 0 };
    Object.assign(objetivo.current, { x: act.x, y: act.y, r: 0, dentro: false });
    let previo = { x: act.x, y: act.y };
    let velocidad = 0;
    let raf = 0;
    const tick = () => {
      const o = objetivo.current;
      const k = reducir ? 1 : 0.13;
      act.x += (o.x - act.x) * k;
      act.y += (o.y - act.y) * k;
      velocidad = velocidad * 0.88 + Math.hypot(o.x - previo.x, o.y - previo.y) * 0.12;
      previo = { x: o.x, y: o.y };
      const meta = o.dentro ? base() + Math.min(movil() ? 50 : 160, velocidad * (movil() ? 3 : 7)) : o.r;
      act.r += (meta - act.r) * (reducir ? 1 : 0.09);
      el.style.setProperty("--x", `${act.x.toFixed(1)}px`);
      el.style.setProperty("--y", `${act.y.toFixed(1)}px`);
      el.style.setProperty("--r", `${Math.max(0, act.r).toFixed(1)}px`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const t: number[] = [];
    if (!reducir) {
      t.push(window.setTimeout(() => { if (!objetivo.current.dentro) objetivo.current.r = base() * 1.5; }, 600));
      t.push(window.setTimeout(() => { if (!objetivo.current.dentro) Object.assign(objetivo.current, { x: w * 0.62, y: h * 0.55 }); }, 1500));
      t.push(window.setTimeout(() => { if (!objetivo.current.dentro) objetivo.current.r = 0; }, 2900));
    }
    return () => { cancelAnimationFrame(raf); t.forEach(clearTimeout); window.clearTimeout(cierre.current); };
  }, []);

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
        className="relative h-[calc(100dvh-3.5rem)] min-h-[520px] w-full touch-pan-y select-none overflow-hidden bg-principal lg:h-[max(100dvh,min(75vw,125dvh))] lg:cursor-none"
        style={{ "--x": "50%", "--y": "45%", "--r": "0px", WebkitTouchCallout: "none", WebkitUserSelect: "none" } as React.CSSProperties}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        onPointerEnter={(e) => apuntar(e.clientX, e.clientY)}
        onPointerMove={(e) => apuntar(e.clientX, e.clientY)}
        onPointerLeave={soltar}
        onPointerDown={(e) => apuntar(e.clientX, e.clientY)}
        onPointerUp={(e) => { if (e.pointerType !== "mouse") soltarTactil(); }}
        onPointerCancel={(e) => { if (e.pointerType !== "mouse") soltarTactil(); else soltar(); }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/inicio/despues.webp"
          alt="Vivienda rehabilitada"
          draggable={false}
          style={{ WebkitTouchCallout: "none" } as React.CSSProperties}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[46%_50%] motion-safe:animate-[acercar_2.4s_cubic-bezier(0.2,0.7,0.2,1)_both]"
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/inicio/antes.jpg"
          alt="La misma vivienda en desuso"
          draggable={false}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-[46%_50%] motion-safe:animate-[acercar_2.4s_cubic-bezier(0.2,0.7,0.2,1)_both]"
          style={{ maskImage: mascara, WebkitMaskImage: mascara, WebkitTouchCallout: "none" } as React.CSSProperties}
        />
        <div
          className={
            "pointer-events-none absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-principal/70 px-4 py-2 text-sm font-medium text-areia transition-opacity duration-700 sm:hidden " +
            (tocado ? "opacity-0" : "opacity-100")
          }
        >
          <Hand className="h-4 w-4" /> Toca la casa y mira cómo estaba
        </div>
        <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-principal/70 via-principal/15 to-transparent px-6 pb-16 pt-8 sm:bottom-0 sm:top-auto lg:bottom-[max(0px,calc(100%-100dvh))] sm:bg-gradient-to-t sm:from-principal/65 sm:via-principal/10 sm:pb-10 sm:pt-24 lg:px-14 lg:pb-14">
          <div className="flex items-end justify-between gap-8">
            <h1 className="max-w-[14ch] text-[clamp(2.4rem,7vw,7.5rem)] font-semibold leading-[0.9] tracking-[-0.045em] text-areia">
              Tu futuro hogar ya existe
            </h1>
            <div
              className={
                "hidden shrink-0 items-center gap-2 pb-3 text-sm font-medium text-areia transition-opacity duration-700 sm:flex " +
                (tocado ? "opacity-0" : "opacity-100")
              }
            >
              <MousePointer2 className="hidden h-4 w-4 lg:block" />
              <Hand className="h-4 w-4 lg:hidden" />
              <span className="hidden lg:inline">Pasa el ratón y mira cómo estaba</span>
              <span className="lg:hidden">Toca la casa y mira cómo estaba</span>
            </div>
          </div>
        </div>
      </div>

      {/* Planteamiento */}
      <section className="mx-auto grid max-w-[1400px] gap-10 px-6 pb-24 pt-20 lg:grid-cols-12 lg:gap-12 lg:px-14 lg:pb-36 lg:pt-36">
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
            Hay casas que esperan a alguien y personas que esperan una casa. Heredai las acerca:
            localiza viviendas en desuso, aclara su situación por vías legítimas y ayuda a que vuelvan
            al mercado a un precio que se pueda pagar.
          </p>
          <a
            href="#contacto-propietario"
            className="group inline-flex w-fit items-center gap-3 rounded-full bg-principal px-7 py-4 text-base font-medium text-areia transition hover:bg-principal-oscuro active:scale-[0.98]"
          >
            Hablemos de tu casa
            <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          </a>
        </div>
      </section>

      {/* Cifras del problema */}
      <section className="bg-principal text-areia" aria-labelledby="cifras">
        <div className="mx-auto max-w-[1400px] px-6 py-24 lg:px-14 lg:py-36">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-12">
            <h2 id="cifras" data-reveal className="text-[clamp(2.2rem,4.6vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.04em] lg:col-span-7">
              Hay casas de sobra.
              <br />
              Falta abrirlas.
            </h2>
            <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="max-w-md text-lg leading-relaxed text-areia lg:col-span-5 lg:text-xl">
              Una casa vacía no es una casa abandonada. Por eso estudiamos cada caso de uno en uno, con calma y con papeles.
            </p>
          </div>
          <div data-reveal style={{ "--d": "160ms" } as React.CSSProperties} className="mt-14 lg:mt-24">
            <div className="text-[clamp(3.2rem,14vw,11rem)] font-semibold leading-[0.85] tracking-[-0.05em] tabular-nums">
              <Contador valor={3837328} />
            </div>
            <div className="mt-6 flex flex-wrap items-baseline justify-between gap-x-10 gap-y-2">
              <p className="max-w-xl text-lg leading-relaxed text-areia lg:text-2xl">viviendas vacías en España. Casi un millón apenas gasta luz: nadie las enciende.</p>
              <p className="text-sm text-bege">INE, Censo de Población y Viviendas 2021</p>
            </div>
          </div>
          <ul className="mt-14 grid gap-3 sm:grid-cols-2 lg:mt-20 lg:grid-cols-4">
            {CIFRAS.map((c, i) => (
              <li key={c.texto} data-reveal style={{ "--d": `${160 + i * 80}ms` } as React.CSSProperties} className="flex flex-col justify-between gap-8 rounded-[1.75rem] bg-principal-oscuro p-6 lg:min-h-[15rem] lg:p-7">
                <span className="text-[clamp(2rem,3vw,2.75rem)] font-semibold leading-none tracking-[-0.03em] tabular-nums">{c.valor}</span>
                <span>
                  <span className="block text-base leading-snug text-areia">{c.texto}</span>
                  <span className="mt-2 block text-sm text-bege">{c.fuente}</span>
                </span>
              </li>
            ))}
          </ul>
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
          <div className="relative min-h-0 overflow-hidden rounded-[2rem] bg-bege lg:col-span-7">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inicio/despues.webp"
              alt="La vivienda, recuperada"
              className="absolute inset-0 h-full w-full object-cover"
              style={{ transform: "scale(calc(1.12 - var(--p, 0) * 0.12))", objectPosition: "46% 50%" }}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/inicio/antes.jpg"
              alt="La vivienda, cerrada"
              className="absolute inset-0 h-full w-full object-cover"
              style={{
                transform: "scale(calc(1.12 - var(--p, 0) * 0.12))",
                objectPosition: "46% 50%",
                clipPath: "inset(0 0 0 calc(var(--w, 0) * 100%))",
              }}
            />
            <div
              aria-hidden
              className="absolute inset-y-0 w-1 bg-areia"
              style={{ left: "calc(var(--w, 0) * 100%)", opacity: "calc(min(var(--w, 0), 1 - var(--w, 0)) * 20)" }}
            />
            <div className="absolute bottom-4 left-4 rounded-full bg-principal px-4 py-2 text-sm font-medium text-areia">
              {paso === 0 ? "En desuso" : paso === 1 ? "En recuperación" : "Habitada de nuevo"}
            </div>
          </div>
        </div>
      </section>

      {/* Antes y después */}
      <section className="mx-auto max-w-[1400px] px-6 py-24 lg:px-14 lg:py-36" aria-labelledby="antes-despues">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-12">
          <h2 id="antes-despues" data-reveal className="text-[clamp(2.1rem,4.6vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal lg:col-span-7">
            Lo que una casa
            <br />
            puede volver a ser
          </h2>
          <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="text-lg leading-relaxed text-slate-900 lg:col-span-5">
            Desliza la barra. A la izquierda, cómo están hoy; a la derecha, una recreación de lo que
            pueden ser con una rehabilitación bien planteada. Las fachadas aguantan más de lo que parece.
          </p>
        </div>
        <div className="mt-12 grid gap-6 lg:mt-16 lg:grid-cols-12 lg:gap-8">
          <figure className="lg:col-span-7" data-reveal>
            <BeforeAfter antes="/inicio/caso1-antes.webp" despues="/inicio/caso1-despues.webp" altAntes="Edificio de esquina con la fachada deteriorada y pintadas" altDespues="Recreación del mismo edificio rehabilitado" ratio="1343 / 1171" />
            <figcaption className="mt-3 text-sm text-slate-600">Edificio de esquina en León. Después: recreación orientativa, no un proyecto ejecutado.</figcaption>
          </figure>
          <figure className="lg:col-span-5" data-reveal style={{ "--d": "120ms" } as React.CSSProperties}>
            <BeforeAfter antes="/inicio/caso2-antes.webp" despues="/inicio/caso2-despues.webp" altAntes="Casa tradicional cerrada en una calle empedrada" altDespues="Recreación de la casa rehabilitada" ratio="1086 / 1448" />
            <figcaption className="mt-3 text-sm text-slate-600">Casa de casco histórico. Después: recreación orientativa.</figcaption>
          </figure>
        </div>
      </section>

      {/* Prioridad: primer hogar */}
      <section className="bg-verde text-areia" aria-labelledby="primer-hogar">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-16 lg:px-14 lg:py-36">
          <div className="lg:col-span-5 lg:pt-6">
            <h2 id="primer-hogar" data-reveal className="text-[clamp(2.6rem,5.8vw,5.5rem)] font-semibold leading-[0.95] tracking-[-0.04em]">
              Primero,
              <br />
              el primer hogar.
            </h2>
            <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="mt-8 max-w-md text-lg leading-relaxed text-areia lg:text-xl">
              Pensamos en quien tiene trabajo, planes y ganas, pero no encuentra una puerta que abrir.
              Una casa recuperada cobra sentido el día que alguien estrena en ella su propia vida.
            </p>
            <div data-reveal style={{ "--d": "200ms" } as React.CSSProperties} className="mt-10 grid grid-cols-2 gap-6 border-areia/0">
              <div>
                <div className="text-4xl font-semibold tracking-tight tabular-nums">403.854</div>
                <p className="mt-2 text-sm leading-relaxed text-bege">viviendas cambiaron de manos por herencia en 2024 (Notariado).</p>
              </div>
              <div>
                <div className="text-4xl font-semibold tracking-tight tabular-nums">+46 %</div>
                <p className="mt-2 text-sm leading-relaxed text-bege">renuncias a herencias al año frente a 2015: unas 55.000.</p>
              </div>
            </div>
          </div>
          <div className="grid gap-4 lg:col-span-7 lg:grid-cols-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-[2rem] lg:col-span-5" data-reveal>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/inicio/hogar-baile.webp" alt="Una pareja baila en el salón de su casa" loading="lazy" className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:duration-[1.6s] hover:scale-[1.03]" />
            </div>
            <div className="relative aspect-[16/9] overflow-hidden rounded-[2rem] lg:col-span-3" data-reveal style={{ "--d": "120ms" } as React.CSSProperties}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/inicio/hogar-abrazo.webp" alt="Una pareja se abraza en la casa que están reformando" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "60% 35%" }} />
            </div>
            <p className="self-end text-base leading-relaxed text-bege lg:col-span-2" data-reveal style={{ "--d": "200ms" } as React.CSSProperties}>
              La obra se acaba. Lo que empieza dentro, no.
            </p>
          </div>
        </div>
      </section>

      {/* Dónde estamos */}
      <section className="bg-slate-50" aria-labelledby="donde">
        <div className="mx-auto max-w-[1400px] px-6 py-24 lg:px-14 lg:py-36">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-12">
            <h2 id="donde" data-reveal className="text-[clamp(2.1rem,4.6vw,4.5rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal lg:col-span-7">
              Empezamos por el noroeste
            </h2>
            <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="text-lg leading-relaxed text-slate-900 lg:col-span-5">
              León y Lugo son las primeras ciudades que recorremos, calle a calle, del centro hacia fuera.
              Cada punto del mapa es trabajo hecho; el resto de España, trabajo por hacer.
            </p>
          </div>
          <div className="mt-12 grid gap-3 lg:mt-16 lg:grid-cols-12">
            <div data-reveal className="relative h-[62vh] min-h-[380px] overflow-hidden rounded-[2rem] bg-areia lg:col-span-8 lg:h-[72vh]">
              <Spain3D ciudades={ciudades} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-4 lg:grid-cols-1 lg:grid-rows-[repeat(2,minmax(0,1fr))_auto]">
              {ciudades.map((c, i) => (
                <div key={c.ine} className="flex flex-col justify-between gap-6 rounded-[2rem] bg-principal p-7 text-areia motion-safe:animate-[aparecer_0.7s_cubic-bezier(0.2,0.7,0.2,1)_both]" style={{ animationDelay: `${i * 90}ms` }}>
                  <div className="text-2xl font-semibold tracking-tight">{c.name}</div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="text-3xl font-semibold tracking-tight tabular-nums">{c.residenciales.toLocaleString("es-ES")}</div>
                      <div className="mt-1 text-sm text-bege">viviendas analizadas</div>
                    </div>
                    <div>
                      <div className="text-3xl font-semibold tracking-tight tabular-nums">{c.con_indicios.toLocaleString("es-ES")}</div>
                      <div className="mt-1 text-sm text-bege">con indicios de desuso</div>
                    </div>
                  </div>
                </div>
              ))}
              <Link href="/" className="group flex items-center justify-between gap-4 rounded-[2rem] bg-areia px-7 py-6 text-lg font-medium text-principal transition hover:bg-bege/60 sm:col-span-2 lg:col-span-1">
                Abrir el mapa de trabajo
                <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Propietarios */}
      <section className="mx-auto grid max-w-[1400px] gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-16 lg:px-14 lg:py-36" aria-labelledby="propietarios">
        <div className="relative aspect-[4/5] overflow-hidden rounded-[2rem] lg:col-span-5" data-reveal>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/inicio/caso2-antes.webp" alt="Puerta cerrada de una casa antigua" loading="lazy" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: "38% 60%", transform: "scale(1.35)", transformOrigin: "38% 62%" }} />
        </div>
        <div className="flex flex-col justify-center lg:col-span-7">
          <h2 id="propietarios" data-reveal className="text-[clamp(2.3rem,5vw,4.75rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal">
            ¿Tienes una casa
            <br />
            en desuso?
          </h2>
          <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="mt-8 max-w-xl text-lg leading-relaxed text-slate-900 lg:text-xl">
            Que una casa no se use no significa que no valga. Te ayudamos a sacarle el máximo partido
            sin que te cueste un disgusto: arreglarla, venderla o alquilarla, con números claros y
            gastando lo justo.
          </p>
          <ul className="mt-10 grid gap-3 sm:grid-cols-3">
            {PROPIETARIO.map((p, i) => (
              <li key={p.titulo} data-reveal style={{ "--d": `${160 + i * 80}ms` } as React.CSSProperties} className="rounded-[1.75rem] bg-bege/35 p-6">
                <div className="text-lg font-semibold text-principal">{p.titulo}</div>
                <p className="mt-3 text-base leading-relaxed text-slate-900">{p.texto}</p>
              </li>
            ))}
          </ul>
          <a
            href="#contacto-propietario"
            data-reveal
            className="group mt-12 inline-flex w-fit items-center gap-3 rounded-full bg-principal px-7 py-4 text-base font-medium text-areia transition hover:bg-principal-oscuro active:scale-[0.98]"
          >
            Cuéntanos tu caso
            <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
          </a>
        </div>
      </section>

      {/* Contacto */}
      <section id="contacto" className="scroll-mt-16 bg-bege/45" aria-labelledby="contacto-titulo">
        <span id="contacto-propietario" className="block scroll-mt-16" aria-hidden />
        <span id="contacto-ayuntamiento" aria-hidden />
        <span id="contacto-busco" aria-hidden />
        <div className="mx-auto grid max-w-[1400px] gap-12 px-6 py-24 lg:grid-cols-12 lg:gap-16 lg:px-14 lg:py-32">
          <div className="lg:col-span-4">
            <h2 id="contacto-titulo" data-reveal className="text-[clamp(2.3rem,4.6vw,4.25rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal">
              Abramos la puerta
            </h2>
            <p data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="mt-6 text-lg leading-relaxed text-slate-900">
              Tanto si tienes una casa como si buscas una, o si gestionas un municipio con viviendas
              dormidas: escríbenos y lo vemos juntos.
            </p>
          </div>
          <div className="lg:col-span-8" data-reveal style={{ "--d": "160ms" } as React.CSSProperties}>
            <ContactForm />
          </div>
        </div>
      </section>

      {/* Origen y cierre */}
      <section className="bg-verde text-areia" aria-labelledby="origen">
        <div className="mx-auto max-w-[1400px] px-6 pb-8 pt-24 lg:px-14 lg:pb-10 lg:pt-36">
          <div className="grid gap-10 lg:grid-cols-12 lg:gap-16">
            <h2 id="origen" data-reveal className="text-[clamp(2.25rem,4.5vw,4rem)] font-semibold leading-none tracking-[-0.035em] text-bege lg:col-span-5">
              Por qué existe Heredai
            </h2>
            <blockquote data-reveal style={{ "--d": "120ms" } as React.CSSProperties} className="text-2xl font-medium leading-snug tracking-tight lg:col-span-7 lg:text-[2.25rem]">
              Nació de una cuenta que no sale: si faltan casas, ninguna de las que ya están construidas
              debería quedarse esperando.
            </blockquote>
          </div>

          <footer className="mt-24 grid gap-12 bg-verde lg:mt-36 lg:grid-cols-12 lg:gap-8">
            <div className="lg:col-span-6">
              <Link href="/inicio" aria-label="Heredai, inicio" className="inline-block">
                <HeredaiLogo className="h-9 w-auto text-areia" />
              </Link>
              <p className="mt-5 max-w-xs text-base leading-relaxed text-bege">Your home already exists.</p>
            </div>
            {COLUMNAS.map((c) => (
              <nav key={c.titulo} aria-label={c.titulo} className="lg:col-span-2">
                <h3 className="text-sm font-medium text-bege">{c.titulo}</h3>
                <ul className="mt-4 grid gap-3">
                  {c.enlaces.map((a) => (
                    <li key={a.href}>
                      <Link href={a.href} className="group inline-flex items-center gap-1.5 text-base text-areia transition hover:text-bege">
                        {a.label}
                        <ArrowRight className="h-4 w-4 -translate-x-1 opacity-0 transition group-hover:translate-x-0 group-hover:opacity-100" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            ))}
            <div className="lg:col-span-2">
              <h3 className="text-sm font-medium text-bege">Contacto</h3>
              <a
                href="#contacto"
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-areia px-5 py-2.5 text-sm font-medium text-verde transition hover:bg-bege active:scale-[0.98]"
              >
                Escríbenos <ArrowRight className="h-4 w-4" />
              </a>
              <a href={`mailto:${CONTACTO_EMAIL}`} className="mt-3 block break-all text-sm text-bege hover:text-areia">{CONTACTO_EMAIL}</a>
            </div>
          </footer>
          <div className="mt-16 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-areia/8 px-5 py-4 text-sm text-bege lg:mt-20">
            <span>© {new Date().getFullYear()} Heredai</span>
            <span>Cifras: INE (Censos 2011 y 2021) y Consejo General del Notariado</span>
          </div>
        </div>
      </section>
    </div>
  );
}

function Contador({ valor }: { valor: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [n, setN] = useState(valor);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    setN(0);
    let raf = 0;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      const t0 = performance.now();
      const paso = (t: number) => {
        const k = Math.min(1, (t - t0) / 1800);
        setN(Math.round(valor * (1 - Math.pow(1 - k, 4))));
        if (k < 1) raf = requestAnimationFrame(paso);
      };
      raf = requestAnimationFrame(paso);
    }, { threshold: 0.4 });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [valor]);
  return <span ref={ref}>{n.toLocaleString("es-ES")}</span>;
}
