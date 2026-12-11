"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import clsx from "clsx";
import {
  BarChart3, Bot, Coins, Database, FileText, Home, Inbox, Landmark, Layers, ListOrdered, LogOut, Mail, Map, MoreHorizontal, Radar, Scale, Settings, X,
} from "lucide-react";
import { api, getToken, setToken } from "@/lib/api";
import { UserContext } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";
import GlobalSearch from "./GlobalSearch";
import { HeredaiLogo, HeredaiMark } from "./Logo";
import { Spinner } from "./ui";

const NAV = [
  { href: "/", label: "Mapa", icon: Map },
  { href: "/clasificacion", label: "Clasificación", icon: ListOrdered },
  { href: "/herencias", label: "Herencias (BOE)", icon: Landmark },
  { href: "/oportunidades", label: "Oportunidades", icon: Inbox },
  { href: "/expedientes", label: "CRM · Expedientes", icon: Layers },
  { href: "/dashboard", label: "Estadísticas", icon: BarChart3 },
  { href: "/rastreo", label: "Rastreo territorial", icon: Radar },
  { href: "/tareas", label: "Tareas legales", icon: Scale },
  { href: "/cartas", label: "Cartas", icon: Mail },
  { href: "/automatizaciones", label: "Automatizaciones", icon: Bot },
  { href: "/informes", label: "Informes", icon: FileText },
  { href: "/costes", label: "Costes", icon: Coins },
  { href: "/fuentes", label: "Fuentes y consultas", icon: Database },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

// Barra inferior del móvil: accesos principales; el resto, en «Más».
const BOTTOM = [
  { href: "/inicio", label: "Inicio", icon: Home },
  { href: "/", label: "Mapa", icon: Map },
  { href: "/clasificacion", label: "Clasificación", icon: ListOrdered },
  { href: "/expedientes", label: "Expedientes", icon: Layers },
];

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMap = pathname === "/";
  const isHome = pathname === "/inicio";

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    api<User>("/auth/me").then(setUser).catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => setMobileOpen(false), [pathname]);

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  // collapsible: barra lateral del ordenador (solo iconos; se despliega al pasar el ratón).
  const navList = (collapsible: boolean) => (
    <nav className={clsx("flex flex-1 flex-col gap-0.5 px-3", collapsible ? "overflow-y-auto overflow-x-hidden" : "")}>
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            title={collapsible ? label : undefined}
            className={clsx(
              "flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2 text-sm transition",
              active ? "bg-areia/12 font-medium text-areia" : "text-bege hover:bg-areia/6 hover:text-areia",
            )}
          >
            <Icon className={clsx("shrink-0", collapsible ? "h-5 w-5" : "h-4 w-4")} />
            <span className={clsx("truncate", collapsible && "opacity-0 transition-opacity duration-200 group-hover/side:opacity-100")}>{label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const userBox = (collapsible: boolean) => (
    <div className={clsx("mx-3 mt-3 flex items-center gap-3 rounded-xl p-2", collapsible ? "group-hover/side:bg-areia/8" : "bg-areia/8 p-3")}>
      {collapsible && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-areia/15 text-sm font-medium text-areia">
          {(user.full_name || user.email).slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className={clsx("min-w-0 whitespace-nowrap", collapsible && "opacity-0 transition-opacity duration-200 group-hover/side:opacity-100")}>
        <div className="truncate text-sm font-medium text-areia">{user.full_name}</div>
        <div className="truncate text-xs text-bege">{ROLE_LABELS[user.role]} · {user.email}</div>
        <button
          className="mt-1 flex items-center gap-1.5 text-xs text-bege hover:text-areia"
          onClick={() => {
            setToken(null);
            router.replace("/login");
          }}
        >
          <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
        </button>
      </div>
    </div>
  );

  // Ordenador: carril de iconos que reserva su sitio; al pasar el ratón se despliega por encima del contenido.
  const side = (
    <div className="relative hidden w-[68px] shrink-0 lg:block">
      <aside className="group/side absolute inset-y-0 left-0 z-[60] flex w-[68px] flex-col overflow-hidden bg-principal py-5 transition-[width,box-shadow] duration-200 ease-out hover:w-64 hover:shadow-[12px_0_40px_-12px_rgba(0,0,0,0.45)]">
        <Link href="/inicio" className="relative mb-6 block h-9 px-[15px]" aria-label="Inicio">
          <HeredaiMark className="absolute left-[15px] top-0.5 h-8 w-auto text-areia transition-opacity duration-200 group-hover/side:opacity-0" />
          <HeredaiLogo className="absolute left-[15px] top-0 h-9 w-auto max-w-none text-areia opacity-0 transition-opacity duration-200 group-hover/side:opacity-100" />
        </Link>
        {navList(true)}
        {userBox(true)}
      </aside>
    </div>
  );

  const moreActive = !BOTTOM.some((b) => isActive(pathname, b.href));

  return (
    <UserContext.Provider value={user}>
      <div className="flex h-[100dvh] overflow-hidden">
        {side}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className={clsx("z-40 h-14 shrink-0 items-center gap-3 border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur lg:px-5", isHome ? "hidden" : "flex")}>
            <Link href="/inicio" className="shrink-0 text-principal lg:hidden" aria-label="Inicio">
              <HeredaiMark className="h-7 w-auto" />
            </Link>
            <GlobalSearch />
          </header>
          <main className={clsx("min-h-0 flex-1", isMap ? "relative" : "overflow-y-auto")}>
            {isMap || isHome ? children : <div className="mx-auto max-w-[1400px] p-4 lg:p-8">{children}</div>}
          </main>

          {/* Móvil: menú abajo */}
          <nav className="relative z-50 grid shrink-0 grid-cols-5 border-t border-areia/10 bg-principal pb-[env(safe-area-inset-bottom)] lg:hidden">
            {BOTTOM.map(({ href, label, icon: Icon }) => {
              const active = isActive(pathname, href) && !mobileOpen;
              return (
                <Link key={href} href={href} className={clsx("flex flex-col items-center gap-0.5 py-2 text-[10px]", active ? "font-medium text-areia" : "text-bege")}>
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
            <button
              className={clsx("flex flex-col items-center gap-0.5 py-2 text-[10px]", mobileOpen || moreActive ? "font-medium text-areia" : "text-bege")}
              onClick={() => setMobileOpen((v) => !v)}
              aria-label="Más opciones"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <MoreHorizontal className="h-5 w-5" />}
              <span>Más</span>
            </button>
          </nav>
        </div>

        {mobileOpen && (
          <div className="fixed inset-0 z-[45] flex flex-col justify-end bg-slate-900/40 lg:hidden" onClick={() => setMobileOpen(false)}>
            <div
              className="mb-[calc(3.5rem+env(safe-area-inset-bottom))] max-h-[75dvh] overflow-y-auto rounded-t-3xl bg-principal py-4"
              onClick={(e) => e.stopPropagation()}
            >
              {navList(false)}
              {userBox(false)}
            </div>
          </div>
        )}
      </div>
    </UserContext.Provider>
  );
}
