"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock } from "lucide-react";
import { login } from "@/lib/api";
import { ErrorBox, Spinner } from "@/components/ui";
import { HeredaiLogo, HeredaiMark } from "@/components/Logo";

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
    <div className="grid min-h-screen bg-areia lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <section className="relative flex flex-col justify-between overflow-hidden bg-principal px-8 py-10 text-areia lg:px-14 lg:py-14">
        <HeredaiMark className="pointer-events-none absolute -bottom-16 -right-24 h-[420px] w-auto text-areia/[0.06] lg:h-[560px]" />
        <HeredaiLogo className="relative h-9 w-auto lg:h-11" />
        <div className="relative mt-16 max-w-md lg:mt-0">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight lg:text-[40px]">Viviendas en desuso en España</h1>
          <p className="mt-4 text-[15px] leading-relaxed text-bege">
            Detección con datos públicos del Catastro y el IGN, investigación de titularidad por vías legítimas y seguimiento de cada expediente.
          </p>
        </div>
        <p className="relative mt-10 text-xs text-bege/80">Uso interno del despacho</p>
      </section>

      <section className="flex items-center justify-center px-4 py-12">
        <form onSubmit={submit} className="w-full max-w-sm">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Acceso</h2>
          <p className="mb-8 mt-1 text-sm text-slate-500">Entra con tu cuenta del despacho.</p>
          <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">Correo</label>
          <input id="email" className="input mb-4 py-2.5 text-base sm:text-sm" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">Contraseña</label>
          <input id="password" className="input mb-6 py-2.5 text-base sm:text-sm" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {error ? <div className="mb-4"><ErrorBox error={error} /></div> : null}
          <button className="btn-brand w-full py-3" disabled={busy}>
            {busy ? <Spinner className="h-4 w-4 text-white" /> : <Lock className="h-4 w-4" />} Entrar
          </button>
          <p className="mt-6 text-xs leading-relaxed text-slate-500">
            Acceso restringido. Todas las consultas quedan registradas conforme al RGPD y la LOPDGDD.
          </p>
        </form>
      </section>
    </div>
  );
}
