"use client";
import { useRef, useState } from "react";

// Inicio: la casa rehabilitada. Un círculo que sigue al ratón (o al dedo) deja ver cómo estaba.
const RADIO = 170; // px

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

  const mascara = `radial-gradient(circle var(--r) at var(--x) var(--y), #000 calc(100% - 2px), transparent 100%)`;

  return (
    <div className="flex flex-col items-center">
      <div
        ref={ref}
        className="relative aspect-[4/3] w-full max-w-5xl cursor-none touch-none select-none overflow-hidden rounded-3xl bg-slate-200 shadow-[0_20px_60px_-25px_rgba(74,38,28,0.55)]"
        style={{ "--x": "50%", "--y": "50%", "--r": activo ? `${RADIO}px` : "0px", transition: "--r 350ms ease-out" } as React.CSSProperties}
        onPointerEnter={(e) => { mover(e.clientX, e.clientY); setActivo(true); }}
        onPointerMove={(e) => mover(e.clientX, e.clientY)}
        onPointerLeave={() => setActivo(false)}
        onPointerDown={(e) => { mover(e.clientX, e.clientY); setActivo(true); }}
        onPointerUp={(e) => { if (e.pointerType !== "mouse") setActivo(false); }}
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
        <div
          className="pointer-events-none absolute rounded-full border border-areia/70 transition-[width,height,opacity] duration-300 ease-out"
          style={{
            left: "var(--x)", top: "var(--y)", width: activo ? RADIO * 2 : 0, height: activo ? RADIO * 2 : 0,
            transform: "translate(-50%, -50%)", opacity: activo ? 1 : 0,
          }}
        />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-principal/85 via-principal/30 to-transparent px-6 pb-7 pt-24 lg:px-10 lg:pb-10">
          <h1 className="text-3xl font-semibold tracking-tight text-areia lg:text-5xl">Tu futuro hogar ya existe</h1>
        </div>
      </div>
    </div>
  );
}
