"use client";
import { useEffect, useState } from "react";
import { Check, Plus, Save } from "lucide-react";
import { api } from "@/lib/api";
import { can, useApi, useUser } from "@/lib/hooks";
import type { Stage, User } from "@/lib/types";
import { fmtDateTime, ROLE_LABELS } from "@/lib/format";
import { ErrorBox, Field, Modal, Notice, PageHeader, Spinner } from "@/components/ui";
import { getTheme, setTheme, THEMES, type ThemeId } from "@/lib/theme";

export default function SettingsPage() {
  const user = useUser();
  if (!can(user, "admin")) return <><PageHeader title="Ajustes" /><div className="mb-5"><Appearance /></div><Notice tone="info">Solo los administradores pueden gestionar usuarios y estados.</Notice></>;
  return (
    <>
      <PageHeader title="Ajustes" subtitle="Apariencia, usuarios, permisos y estados del CRM." />
      <div className="mb-5"><Appearance /></div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Users />
        <Stages />
      </div>
    </>
  );
}

function Appearance() {
  const [tema, setTema] = useState<ThemeId>("granate");
  useEffect(() => setTema(getTheme()), []);
  return (
    <section className="panel p-5">
      <h3 className="font-semibold">Apariencia</h3>
      <p className="mb-4 mt-1 text-sm text-slate-500">Color principal de la interfaz. Se guarda en este navegador.</p>
      <div className="grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Color principal">
        {THEMES.map((t) => {
          const on = tema === t.id;
          return (
            <button
              key={t.id}
              role="radio"
              aria-checked={on}
              onClick={() => { setTheme(t.id); setTema(t.id); }}
              className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${on ? "border-principal ring-2 ring-principal" : "border-slate-200 hover:bg-slate-50"}`}
            >
              <span className="flex h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-slate-200">
                <span className="w-1/3" style={{ background: t.principal }} />
                <span className="flex flex-1 items-center justify-center bg-areia"><span className="h-2.5 w-6 rounded" style={{ background: t.acento }} /></span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">{t.label}</span>
                <span className="block text-xs text-slate-500">{t.hint}</span>
              </span>
              {on && <Check className="h-4 w-4 shrink-0 text-principal" />}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function Users() {
  const { data, reload } = useApi<User[]>("/users");
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ email: "", full_name: "", role: "analyst", password: "" });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  return (
    <section className="panel p-5">
      <div className="mb-3 flex items-center justify-between"><h3 className="font-semibold">Usuarios</h3><button className="btn-outline" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Nuevo usuario</button></div>
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="py-2">Usuario</th><th>Rol</th><th>Activo</th><th>Último acceso</th></tr></thead>
        <tbody>
          {data?.map((u) => (
            <tr key={u.id} className="table-row">
              <td className="py-2"><div className="font-medium">{u.full_name}</div><div className="text-xs text-slate-500">{u.email}</div></td>
              <td><select className="input h-8 w-40 py-1 text-xs" value={u.role} onChange={async (e) => { await api(`/users/${u.id}`, { method: "PATCH", json: { role: e.target.value } }); reload(); }}>{Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>
              <td><input type="checkbox" className="accent-brand-600" checked={u.active} onChange={async (e) => { await api(`/users/${u.id}`, { method: "PATCH", json: { active: e.target.checked } }); reload(); }} /></td>
              <td className="text-xs text-slate-500">{fmtDateTime(u.last_login_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-xs text-slate-500">Roles: Administrador (todo), Analista (investigación, titularidad, rastreo), Gestor comercial (CRM, notas, contacto), Consulta (solo lectura).</p>
      <Modal open={open} onClose={() => setOpen(false)} title="Nuevo usuario">
        <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setError(null); try { await api("/users", { method: "POST", json: f }); setOpen(false); setF({ email: "", full_name: "", role: "analyst", password: "" }); reload(); } catch (err) { setError(err); } finally { setBusy(false); } }}>
          <Field label="Nombre"><input className="input" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></Field>
          <Field label="Correo"><input className="input" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Field>
          <Field label="Rol"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>{Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Contraseña inicial (mín. 10 caracteres)"><input className="input" type="password" minLength={10} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></Field>
          <ErrorBox error={error} />
          <div className="flex justify-end"><button className="btn-brand" disabled={busy}>{busy && <Spinner className="h-4 w-4 text-white" />} Crear</button></div>
        </form>
      </Modal>
    </section>
  );
}

function StageRow({ s, onSaved }: { s: Stage; onSaved: () => void }) {
  const [f, setF] = useState({ label: s.label, color: s.color, position: s.position ?? 0, is_terminal: !!s.is_terminal, active: s.active !== false });
  const [error, setError] = useState<unknown>(null);
  return (
    <tr className="table-row">
      <td className="py-1.5"><input className="input h-8 w-14 py-1 text-xs" type="number" value={f.position} onChange={(e) => setF({ ...f, position: +e.target.value })} /></td>
      <td><input className="input h-8 py-1 text-xs" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /><div className="font-mono text-[10px] text-slate-400">{s.key}</div></td>
      <td><input type="color" className="h-8 w-10 rounded" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></td>
      <td className="text-center"><input type="checkbox" className="accent-brand-600" checked={f.is_terminal} onChange={(e) => setF({ ...f, is_terminal: e.target.checked })} /></td>
      <td className="text-center"><input type="checkbox" className="accent-brand-600" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /></td>
      <td><button className="btn-ghost p-1.5" title="Guardar" onClick={async () => { setError(null); try { await api(`/pipeline-stages/${s.id}`, { method: "PATCH", json: { key: s.key, ...f } }); onSaved(); } catch (e) { setError(e); } }}><Save className="h-4 w-4" /></button>{error ? <ErrorBox error={error} /> : null}</td>
    </tr>
  );
}

function Stages() {
  const { data, reload } = useApi<Stage[]>("/pipeline-stages");
  const [label, setLabel] = useState("");
  return (
    <section className="panel p-5">
      <h3 className="mb-3 font-semibold">Estados del CRM (editables)</h3>
      <table className="w-full text-sm">
        <thead className="text-left text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="py-2">Orden</th><th>Nombre</th><th>Color</th><th className="text-center">Final</th><th className="text-center">Activo</th><th /></tr></thead>
        <tbody>{data?.map((s) => <StageRow key={s.id} s={s} onSaved={reload} />)}</tbody>
      </table>
      <form className="mt-3 flex gap-2" onSubmit={async (e) => { e.preventDefault(); await api("/pipeline-stages", { method: "POST", json: { label, color: "#64748b", position: (data?.length ?? 0) } }); setLabel(""); reload(); }}>
        <input className="input" placeholder="Nuevo estado…" value={label} onChange={(e) => setLabel(e.target.value)} required />
        <button className="btn-outline"><Plus className="h-4 w-4" /> Añadir</button>
      </form>
    </section>
  );
}
