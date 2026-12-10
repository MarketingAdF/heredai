"use client";
import { useEffect, useRef, useState } from "react";
import { Download, FileAudio, FileText, Image as ImageIcon, Link2, Pin, Trash2, Upload } from "lucide-react";
import { api, attachmentUrl, getToken } from "@/lib/api";
import { can, useUser } from "@/lib/hooks";
import type { Attachment, CaseDetail } from "@/lib/types";
import { fmtBytes, fmtDateTime } from "@/lib/format";
import { Empty, ErrorBox, Spinner } from "@/components/ui";

const NOTE_KINDS: Record<string, string> = { nota: "Nota", visita: "Visita", llamada: "Llamada", observacion: "Observación", enlace: "Enlace", transcripcion: "Transcripción" };

function Thumb({ a }: { a: Attachment }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (a.kind !== "photo") return;
    let u: string | null = null;
    attachmentUrl(a.id).then((x) => { u = x; setUrl(x); }).catch(() => undefined);
    return () => { if (u) URL.revokeObjectURL(u); };
  }, [a.id, a.kind]);
  if (a.kind === "photo") {
    // eslint-disable-next-line @next/next/no-img-element
    return url ? <img src={url} alt={a.caption ?? a.filename} className="h-36 w-full rounded-lg object-cover" /> : <div className="flex h-36 items-center justify-center rounded-lg bg-slate-100"><Spinner /></div>;
  }
  const Icon = a.kind === "audio" ? FileAudio : FileText;
  return <div className="flex h-36 items-center justify-center rounded-lg bg-slate-50 text-slate-400"><Icon className="h-10 w-10" /></div>;
}

async function download(a: Attachment) {
  const res = await fetch(`/api/attachments/${a.id}/content`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const el = document.createElement("a");
  el.href = URL.createObjectURL(await res.blob());
  el.download = a.filename;
  el.click();
}

export default function FilesTab({ c, reload }: { c: CaseDetail; reload: () => void }) {
  const user = useUser();
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("nota");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [upKind, setUpKind] = useState("photo");
  const [caption, setCaption] = useState("");
  const [sensitive, setSensitive] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/cases/${c.id}/notes`, { method: "POST", json: { body, kind, link_url: link || null } });
      setBody("");
      setLink("");
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    try {
      for (const f of Array.from(files)) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("kind", upKind);
        if (caption) fd.append("caption", caption);
        fd.append("is_sensitive", String(sensitive));
        await api(`/cases/${c.id}/attachments`, { method: "POST", body: fd });
      }
      setCaption("");
      if (file.current) file.current.value = "";
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
      <section className="panel p-5 xl:col-span-2">
        <h3 className="mb-3 font-semibold">Notas</h3>
        {can(user, "agent") && (
          <form onSubmit={addNote} className="mb-4 space-y-2">
            <div className="flex gap-2">
              <select className="input w-40" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(NOTE_KINDS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <input className="input" placeholder="Enlace (opcional)" value={link} onChange={(e) => setLink(e.target.value)} />
            </div>
            <textarea className="input" rows={3} placeholder="Escribe una nota…" value={body} onChange={(e) => setBody(e.target.value)} required />
            <div className="flex justify-end"><button className="btn-primary" disabled={busy || !body.trim()}>Añadir nota</button></div>
          </form>
        )}
        <ErrorBox error={error} />
        {c.notes.length === 0 ? <Empty title="Sin notas" /> : (
          <div className="space-y-2">
            {c.notes.map((n) => (
              <div key={n.id} className="rounded-xl border border-slate-100 p-3">
                <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                  <span className="flex items-center gap-1.5">{n.pinned && <Pin className="h-3 w-3" />}<span className="chip bg-slate-100 text-slate-600">{NOTE_KINDS[n.kind] ?? n.kind}</span> {n.author ?? "—"} · {fmtDateTime(n.created_at)}</span>
                  {(can(user, "admin") || n.author_id === user?.id) && (
                    <span className="flex gap-1">
                      <button className="btn-ghost p-1" title={n.pinned ? "Desfijar" : "Fijar"} onClick={async () => { await api(`/notes/${n.id}`, { method: "PATCH", json: { body: n.body, kind: n.kind, link_url: n.link_url, pinned: !n.pinned } }); reload(); }}><Pin className="h-3.5 w-3.5" /></button>
                      <button className="btn-ghost p-1" title="Eliminar" onClick={async () => { if (confirm("¿Eliminar nota?")) { await api(`/notes/${n.id}`, { method: "DELETE" }); reload(); } }}><Trash2 className="h-3.5 w-3.5" /></button>
                    </span>
                  )}
                </div>
                <div className="whitespace-pre-wrap text-sm">{n.body}</div>
                {n.link_url && <a href={n.link_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs text-brand-600 hover:underline"><Link2 className="h-3 w-3" />{n.link_url}</a>}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="panel p-5 xl:col-span-3">
        <h3 className="mb-3 font-semibold">Fotografías, documentos y audios</h3>
        {can(user, "agent") && (
          <div className="mb-4 flex flex-wrap items-end gap-2 rounded-xl bg-slate-50 p-3">
            <select className="input w-36" value={upKind} onChange={(e) => setUpKind(e.target.value)}>
              <option value="photo">Fotografía</option><option value="document">Documento</option><option value="audio">Audio</option>
            </select>
            <input className="input min-w-40 flex-1" placeholder="Descripción" value={caption} onChange={(e) => setCaption(e.target.value)} />
            <label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" className="accent-brand-600" checked={sensitive} onChange={(e) => setSensitive(e.target.checked)} /> Datos personales</label>
            <input ref={file} type="file" multiple className="hidden" onChange={(e) => upload(e.target.files)} accept={upKind === "photo" ? "image/*" : upKind === "audio" ? "audio/*" : ".pdf,.doc,.docx,.odt,.txt,.xlsx,.csv,image/*"} />
            <button className="btn-brand" disabled={busy} onClick={() => file.current?.click()}>{busy ? <Spinner className="h-4 w-4 text-white" /> : <Upload className="h-4 w-4" />} Subir</button>
          </div>
        )}
        {c.attachments.length === 0 ? <Empty icon={<ImageIcon className="h-5 w-5" />} title="Sin archivos" /> : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            {c.attachments.map((a) => (
              <div key={a.id} className="group rounded-xl border border-slate-100 p-2">
                <Thumb a={a} />
                <div className="mt-2 truncate text-xs font-medium" title={a.filename}>{a.caption || a.filename}</div>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>{fmtBytes(a.size_bytes)} · {a.uploaded_by ?? "—"}{a.is_sensitive ? " · sensible" : ""}</span>
                  <span className="flex gap-0.5">
                    <button className="btn-ghost p-1" onClick={() => download(a)} title="Descargar"><Download className="h-3.5 w-3.5" /></button>
                    {can(user, "agent") && <button className="btn-ghost p-1" title="Eliminar" onClick={async () => { if (confirm("¿Eliminar archivo?")) { await api(`/attachments/${a.id}`, { method: "DELETE" }); reload(); } }}><Trash2 className="h-3.5 w-3.5" /></button>}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400">{fmtDateTime(a.created_at)}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
