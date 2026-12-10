"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, Lock } from "lucide-react";
import { login } from "@/lib/api";
import { ErrorBox, Spinner } from "@/components/ui";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email, password);
      router.replace("/");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 p-4">
      <div className="pointer-events-none absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-brand-600/30 blur-[120px]" />
      <div className="pointer-events-none absolute -bottom-40 -right-40 h-[480px] w-[480px] rounded-full bg-indigo-600/20 blur-[120px]" />
      <form onSubmit={submit} className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-white/[0.04] p-8 shadow-2xl backdrop-blur-xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-600 text-white">
            <Activity className="h-5 w-5" />
          </div>
          <div>
            <div className="font-semibold text-white">Inmobiliaria Intelligence</div>
            <div className="text-xs text-slate-400">Investigación territorial · España</div>
          </div>
        </div>
        <label className="mb-1 block text-xs font-medium text-slate-300">Correo</label>
        <input className="mb-4 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label className="mb-1 block text-xs font-medium text-slate-300">Contraseña</label>
        <input className="mb-6 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none focus:border-brand-500" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error ? <div className="mb-4"><ErrorBox error={error} /></div> : null}
        <button className="btn-brand w-full py-2.5" disabled={busy}>
          {busy ? <Spinner className="h-4 w-4 text-white" /> : <Lock className="h-4 w-4" />} Entrar
        </button>
        <p className="mt-6 text-center text-[11px] leading-relaxed text-slate-500">
          Acceso restringido. Todas las consultas quedan registradas conforme al RGPD y la LOPDGDD.
        </p>
      </form>
    </div>
  );
}
