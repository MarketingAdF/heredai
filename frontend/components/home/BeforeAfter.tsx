"use client";
import { useRef, useState } from "react";
import { MoveHorizontal } from "lucide-react";

/** Comparador antes / después: se arrastra la barra (ratón, dedo o teclado). */
export default function BeforeAfter({ antes, despues, altAntes, altDespues, ratio }: { antes: string; despues: string; altAntes: string; altDespues: string; ratio: string }) {
  const [pos, setPos] = useState(50);
  const box = useRef<HTMLDivElement>(null);
  const arrastrando = useRef(false);

  function mover(clientX: number) {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setPos(Math.min(100, Math.max(0, ((clientX - r.left) / r.width) * 100)));
  }

  return (
    <div
      ref={box}
      className="relative w-full touch-pan-y select-none overflow-hidden rounded-[2rem] bg-bege"
      style={{ aspectRatio: ratio, WebkitTouchCallout: "none" } as React.CSSProperties}
      onPointerDown={(e) => { arrastrando.current = true; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); mover(e.clientX); }}
      onPointerMove={(e) => { if (arrastrando.current || e.pointerType === "mouse") mover(e.clientX); }}
      onPointerUp={() => { arrastrando.current = false; }}
      onPointerCancel={() => { arrastrando.current = false; }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={despues} alt={altDespues} draggable={false} loading="lazy" className="pointer-events-none absolute inset-0 h-full w-full object-cover" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={antes}
        alt={altAntes}
        draggable={false}
        loading="lazy"
        className="pointer-events-none absolute inset-0 h-full w-full object-cover"
        style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
      />
      <div className="pointer-events-none absolute inset-y-0 w-[3px] -translate-x-1/2 bg-areia" style={{ left: `${pos}%` }} />
      <button
        type="button"
        role="slider"
        aria-label="Comparar antes y después"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(pos)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setPos((p) => Math.max(0, p - 5));
          if (e.key === "ArrowRight") setPos((p) => Math.min(100, p + 5));
        }}
        className="absolute top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-areia text-principal shadow-[0_10px_30px_-10px_rgba(0,0,0,0.5)] transition-transform active:scale-95"
        style={{ left: `${pos}%` }}
      >
        <MoveHorizontal className="h-5 w-5" />
      </button>
      <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-principal px-3 py-1 text-sm font-medium text-areia">Antes</span>
      <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-areia px-3 py-1 text-sm font-medium text-principal">Después</span>
    </div>
  );
}
