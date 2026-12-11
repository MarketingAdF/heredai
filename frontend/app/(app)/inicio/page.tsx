"use client";
import { useState } from "react";

// Inicio: la casa rehabilitada; al pasar el ratón (o tocar, en el móvil) se ve cómo estaba.
export default function InicioPage() {
  const [antes, setAntes] = useState(false);

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        className="group relative block aspect-[4/3] w-full max-w-5xl overflow-hidden rounded-3xl bg-slate-200 shadow-[0_20px_60px_-25px_rgba(74,38,28,0.55)]"
        onClick={() => setAntes((v) => !v)}
        aria-label="Ver cómo estaba la vivienda"
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/inicio/despues.webp" alt="Vivienda rehabilitada" className="absolute inset-0 h-full w-full object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/inicio/antes.jpg"
          alt="La misma vivienda en desuso"
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 group-hover:opacity-100 ${antes ? "opacity-100" : "opacity-0"}`}
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-principal/85 via-principal/30 to-transparent px-6 pb-7 pt-24 text-left lg:px-10 lg:pb-10">
          <h1 className="text-3xl font-semibold tracking-tight text-areia lg:text-5xl">Tu futuro hogar ya existe</h1>
        </div>
      </button>
    </div>
  );
}
