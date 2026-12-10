"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import clsx from "clsx";
import {
  BarChart3, Bot, Coins, Database, FileText, House, Inbox, Layers, LogOut, Map, Menu, Radar, Scale, Settings, X,
} from "lucide-react";
import { api, getToken, setToken } from "@/lib/api";
import { UserContext } from "@/lib/hooks";
import type { User } from "@/lib/types";
import { ROLE_LABELS } from "@/lib/format";
import GlobalSearch from "./GlobalSearch";
import { Spinner } from "./ui";

const NAV = [
  { href: "/", label: "Mapa", icon: Map },
  { href: "/oportunidades", label: "Oportunidades", icon: Inbox },
  { href: "/expedientes", label: "CRM · Expedientes", icon: Layers },
  { href: "/dashboard", label: "Estadísticas", icon: BarChart3 },
  { href: "/rastreo", label: "Rastreo territorial", icon: Radar },
  { href: "/tareas", label: "Tareas legales", icon: Scale },
  { href: "/automatizaciones", label: "Automatizaciones", icon: Bot },
  { href: "/informes", label: "Informes", icon: FileText },
  { href: "/costes", label: "Costes", icon: Coins },
  { href: "/fuentes", label: "Fuentes y consultas", icon: Database },
  { href: "/ajustes", label: "Ajustes", icon: Settings },
];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<User | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMap = pathname === "/";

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

  const nav = (
    <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
      {NAV.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={clsx(
              "flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
              active ? "bg-white/10 font-medium text-white" : "text-slate-400 hover:bg-white/5 hover:text-slate-100",
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const side = (
    <aside className="flex h-full w-64 flex-col bg-slate-950 py-4">
      <div className="mb-5 flex items-center gap-2.5 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-600 text-white shadow-lg shadow-brand-600/30">
          <House className="h-4 w-4" />
        </div>
        <div className="leading-tight">
          <div className="text-sm font-semibold tracking-wide text-white">HEREDAI</div>
          <div className="text-[11px] text-slate-400">Viviendas en desuso</div>
        </div>
      </div>
      {nav}
      <div className="mx-3 mt-3 rounded-xl bg-white/5 p-3">
        <div className="truncate text-sm font-medium text-white">{user.full_name}</div>
        <div className="truncate text-xs text-slate-400">{ROLE_LABELS[user.role]} · {user.email}</div>
        <button
          className="mt-2 flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
          onClick={() => {
            setToken(null);
            router.replace("/login");
          }}
        >
          <LogOut className="h-3.5 w-3.5" /> Cerrar sesión
        </button>
      </div>
    </aside>
  );

  return (
    <UserContext.Provider value={user}>
      <div className="flex h-screen overflow-hidden">
        <div className="hidden lg:block">{side}</div>
        {mobileOpen && (
          <div className="fixed inset-0 z-[90] flex lg:hidden" onClick={() => setMobileOpen(false)}>
            <div onClick={(e) => e.stopPropagation()}>{side}</div>
            <div className="flex-1 bg-slate-900/40" />
          </div>
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="z-40 flex h-14 shrink-0 items-center gap-3 border-b border-slate-200/80 bg-white/90 px-3 backdrop-blur lg:px-5">
            <button className="btn-ghost p-2 lg:hidden" onClick={() => setMobileOpen((v) => !v)} aria-label="Menú">
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <GlobalSearch />
          </header>
          <main className={clsx("min-h-0 flex-1", isMap ? "relative" : "overflow-y-auto")}>
            {isMap ? children : <div className="mx-auto max-w-[1400px] p-4 lg:p-8">{children}</div>}
          </main>
        </div>
      </div>
    </UserContext.Provider>
  );
}
