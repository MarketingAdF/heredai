import type { Metadata } from "next";
import Link from "next/link";
import { HeredaiLogo } from "@/components/Logo";
import ContactForm from "@/components/home/ContactForm";

export const metadata: Metadata = {
  title: "¿Tienes una casa en desuso? · Heredai",
  description: "Te ayudamos a darle una salida a tu vivienda: papeles, arreglo, venta o alquiler, gastando lo justo.",
};

// Página pública (sin iniciar sesión): es donde llevan los códigos QR de las cartas.
export default function Propietarios() {
  return (
    <div className="min-h-[100dvh] bg-areia text-slate-900">
      <header className="bg-principal">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-5">
          <HeredaiLogo className="h-8 w-auto text-areia" />
          <Link href="/legal/privacidad" className="text-sm text-bege hover:text-areia">Privacidad</Link>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-12 px-6 py-14 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-4">
          <h1 className="text-[clamp(2.2rem,5vw,3.5rem)] font-semibold leading-[0.95] tracking-[-0.04em] text-principal">
            Tu casa puede volver a abrirse
          </h1>
          <p className="mt-6 text-lg leading-relaxed">
            Si has recibido nuestra carta, gracias por llegar hasta aquí. Cuéntanos tu caso y te ayudamos,
            sin compromiso, a decidir qué hacer con la vivienda: arreglarla, venderla o alquilarla.
          </p>
          <p className="mt-4 text-base leading-relaxed text-slate-700">
            ¿No es tuya o no quieres más cartas? Escríbenos con la referencia y no volveremos a escribir.
          </p>
        </div>
        <div className="lg:col-span-8">
          <ContactForm />
        </div>
      </main>
    </div>
  );
}
