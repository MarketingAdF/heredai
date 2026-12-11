"use client";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleDashed, ExternalLink, MinusCircle, SearchCheck } from "lucide-react";
import { api } from "@/lib/api";
import { ErrorBox, Modal, Spinner } from "@/components/ui";

type Paso = {
  clave: string;
  titulo: string;
  estado: "ok" | "sin_resultado" | "pendiente" | "no_disponible" | "error";
  detalle: string;
  url?: string;
  items?: { titulo: string; fecha?: string; url?: string }[];
};

const ICONO: Record<Paso["estado"], React.ReactNode> = {
  ok: <CheckCircle2 className="h-5 w-5 text-emerald-600" />,
  sin_resultado: <MinusCircle className="h-5 w-5 text-slate-400" />,
  pendiente: <CircleDashed className="h-5 w-5 text-amber-600" />,
  no_disponible: <MinusCircle className="h-5 w-5 text-slate-400" />,
  error: <AlertTriangle className="h-5 w-5 text-red-600" />,
};

const QUE_HACE = [
  "Catastro: refresca la dirección y los inmuebles (datos públicos).",
  "Boletines oficiales: anuncios que citan esta referencia catastral.",
  "Titularidad: comprueba si hay un titular acreditado con documento.",
  "Contacto en internet: solo sobre titulares documentados, nunca por apellidos.",
  "Prepara las tareas que tiene que hacer una persona (nota simple, edictos).",
];

/** Botón «Buscar titular y contacto»: lanza la búsqueda completa por vías legítimas y muestra el resultado de cada paso. */
export default function FullSearch({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pasos, setPasos] = useState<Paso[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  async function lanzar() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ pasos: Paso[] }>(`/cases/${caseId}/full-search`, { method: "POST" });
      setPasos(r.pasos);
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="btn-primary" onClick={() => { setPasos(null); setError(null); setOpen(true); }}>
        <SearchCheck className="h-4 w-4" /> Buscar titular y contacto
      </button>
      <Modal open={open} onClose={() => !busy && setOpen(false)} title="Búsqueda de titular y contacto" wide>
        {!pasos ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">Recorre en un solo paso todas las vías legítimas que tiene Heredai para este inmueble:</p>
            <ul className="space-y-1.5 text-sm text-slate-700">
              {QUE_HACE.map((t) => <li key={t} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-principal" />{t}</li>)}
            </ul>
            <p className="text-xs text-slate-500">No envía comunicaciones ni genera costes: lo que requiere pago o una solicitud oficial queda como tarea para una persona.</p>
            <ErrorBox error={error} />
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setOpen(false)} disabled={busy}>Cancelar</button>
              <button className="btn-primary" onClick={lanzar} disabled={busy}>
                {busy ? <><Spinner className="h-4 w-4 text-white" /> Buscando…</> : <><SearchCheck className="h-4 w-4" /> Empezar búsqueda</>}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {pasos.map((p) => (
              <div key={p.clave} className="flex gap-3 rounded-xl bg-slate-50 p-3">
                <div className="pt-0.5">{ICONO[p.estado]}</div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{p.titulo}</div>
                  <div className="text-sm text-slate-700">{p.detalle}</div>
                  {p.items && p.items.length > 0 && (
                    <ul className="mt-1.5 space-y-1 text-xs text-slate-600">
                      {p.items.map((it, i) => (
                        <li key={i}>
                          {it.url ? <a className="underline hover:text-slate-900" href={it.url} target="_blank" rel="noreferrer">{it.titulo}</a> : it.titulo}
                          {it.fecha ? ` · ${it.fecha}` : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  {p.url && <a className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-principal hover:underline" href={p.url} target="_blank" rel="noreferrer">Abrir fuente <ExternalLink className="h-3 w-3" /></a>}
                </div>
              </div>
            ))}
            <p className="text-xs text-slate-500">Todo queda anotado en el historial del expediente. Ningún resultado se da por bueno hasta que lo valide una persona.</p>
            <div className="flex justify-end"><button className="btn-primary" onClick={() => setOpen(false)}>Hecho</button></div>
          </div>
        )}
      </Modal>
    </>
  );
}
