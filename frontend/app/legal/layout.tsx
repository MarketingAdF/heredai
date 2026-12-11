import Link from "next/link";
import { HeredaiLogo } from "@/components/Logo";

// Páginas legales públicas (no exigen iniciar sesión). Textos provisionales: el despacho
// debe completar los datos entre corchetes y revisarlos antes de abrir la plataforma.
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-areia text-slate-900">
      <header className="bg-principal">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-5">
          <Link href="/inicio" aria-label="Heredai, inicio">
            <HeredaiLogo className="h-8 w-auto text-areia" />
          </Link>
          <nav className="flex gap-5 text-sm text-bege">
            <Link className="hover:text-areia" href="/legal/aviso-legal">Aviso legal</Link>
            <Link className="hover:text-areia" href="/legal/privacidad">Privacidad</Link>
            <Link className="hover:text-areia" href="/legal/cookies">Cookies</Link>
            <Link className="hover:text-areia" href="/legal/contacto">Contacto</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-6 py-14 lg:py-20">
        <p className="mb-10 rounded-2xl bg-bege/40 px-5 py-4 text-sm leading-relaxed">
          Texto provisional. Los datos entre corchetes están pendientes y el despacho debe revisar
          el contenido antes de usarlo de forma definitiva.
        </p>
        <article className="legal">{children}</article>
      </main>
    </div>
  );
}
