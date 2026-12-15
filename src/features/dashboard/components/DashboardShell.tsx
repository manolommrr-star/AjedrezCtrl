"use client";

import { ClipboardCheck, LogOut, Settings, Trophy, Users } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { DashboardSection } from "@/core/types/supabase";
import { Btn, Sheet, initials } from "@/features/dashboard/components/ui";

const NAV: { id: DashboardSection; label: string; icon: typeof Trophy }[] = [
  { id: "torneos", label: "Torneo", icon: Trophy },
  { id: "administracion", label: "Administración", icon: Users },
  { id: "asistencia", label: "Asistencia", icon: ClipboardCheck },
  { id: "configuracion", label: "Ajustes", icon: Settings },
];

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="grid h-8 w-8 place-items-center rounded-xl bg-[#81B64C] text-lg leading-none text-[#14210C]" aria-hidden>
        ♞
      </span>
      {!compact && <span className="text-[15px] font-extrabold tracking-tight">AjedrezCtrl</span>}
    </span>
  );
}

interface DashboardShellProps {
  active: DashboardSection;
  onNavigate: (section: DashboardSection) => void;
  title: string;
  subtitle?: string | null;
  user: { name: string; email: string };
  onSignOut: () => Promise<void> | void;
  playersCount?: number;
  /** Oculta la navegación inferior (p. ej. mientras se edita un formulario). */
  hideNav?: boolean;
  /** Fondo oscuro para el escáner. */
  dark?: boolean;
  children: ReactNode;
}

/**
 * Estructura del panel: encabezado blanco + navegación inferior en celular,
 * barra lateral en escritorio (lg+).
 */
export function DashboardShell({
  active,
  onNavigate,
  title,
  subtitle,
  user,
  onSignOut,
  playersCount,
  hideNav = false,
  dark = false,
  children,
}: DashboardShellProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  // Expose the header height so sticky toolbars (search) can sit right under it.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const apply = () => document.documentElement.style.setProperty("--dash-header", `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const badge = (id: DashboardSection) =>
    id === "administracion" && playersCount ? (playersCount > 99 ? "99+" : String(playersCount)) : null;

  return (
    <div className={`min-h-dvh ${dark ? "bg-[#1F4A24]" : "bg-[#F3F8EF]"} text-[#1C2B1F]`}>
      {/* --------------------------- desktop rail --------------------------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] flex-col border-r border-[#DCE8D4] bg-white px-4 py-5 lg:flex">
        <div className="px-2">
          <BrandMark />
          <p className="mt-1 pl-10 text-[11px] font-semibold tracking-wide text-[#5C6B5F] uppercase">Organizador</p>
        </div>
        <nav aria-label="Menú principal" className="mt-8 flex flex-col gap-1">
          {NAV.map(({ id, label, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-[15px] font-semibold transition ${
                  isActive ? "bg-[#E6F2DE] text-[#1F4A24]" : "text-[#5C6B5F] hover:bg-[#F3F8EF] hover:text-[#1C2B1F]"
                }`}
              >
                <Icon className={`h-5 w-5 ${isActive ? "text-[#2A6B2E]" : ""}`} />
                {label}
                {badge(id) && (
                  <span className="ml-auto rounded-full bg-[#E6F2DE] px-2 py-0.5 text-xs font-bold text-[#2A6B2E]">{badge(id)}</span>
                )}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className="mt-auto flex cursor-pointer items-center gap-3 rounded-xl p-2 text-left hover:bg-[#F3F8EF]"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#81B64C] text-sm font-bold text-[#14210C]">
            {initials(user.name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold">{user.name}</span>
            <span className="block truncate text-xs text-[#5C6B5F]">{user.email}</span>
          </span>
        </button>
      </aside>

      <div className="lg:pl-[248px]">
        {/* ------------------------------ header ------------------------------ */}
        <header ref={headerRef} className="sticky top-0 z-20 border-b border-[#DCE8D4] bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),10px)] pb-3 lg:py-4">
            <span className="lg:hidden">
              <BrandMark compact />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-lg leading-tight font-bold">{title}</h1>
              {subtitle && <p className="truncate text-[13px] font-medium text-[#2A6B2E]">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label="Mi cuenta"
              className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E6F2DE] text-sm font-bold text-[#1F4A24] active:bg-[#DCE8D4] lg:hidden"
            >
              {initials(user.name)}
            </button>
          </div>
        </header>

        <main
          className={`mx-auto max-w-3xl px-4 pt-4 ${
            hideNav ? "pb-32" : "pb-[calc(88px+env(safe-area-inset-bottom))]"
          } lg:pb-12`}
        >
          {children}
        </main>
      </div>

      {/* --------------------------- mobile tab bar --------------------------- */}
      {!hideNav && (
        <nav
          aria-label="Navegación"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-[#DCE8D4] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <ul className="mx-auto grid h-16 max-w-md grid-cols-4">
            {NAV.map(({ id, label, icon: Icon }) => {
              const isActive = active === id;
              return (
                <li key={id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(id)}
                    aria-current={isActive ? "page" : undefined}
                    className="relative flex h-full w-full cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-semibold"
                  >
                    <span
                      className={`grid h-8 w-14 place-items-center rounded-full transition ${
                        isActive ? "bg-[#E6F2DE] text-[#2A6B2E]" : "text-[#5C6B5F]"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className={isActive ? "text-[#1C2B1F]" : "text-[#5C6B5F]"}>{label}</span>
                    {badge(id) && (
                      <span className="absolute top-1 left-1/2 ml-2 min-w-5 rounded-full bg-[#81B64C] px-1 text-center text-[10px] leading-5 font-bold text-[#14210C]">
                        {badge(id)}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {/* ------------------------------ account ------------------------------ */}
      <Sheet
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        title="Mi cuenta"
        footer={
          <Btn
            variant="danger"
            size="lg"
            full
            loading={signingOut}
            icon={<LogOut className="h-5 w-5" />}
            onClick={async () => {
              setSigningOut(true);
              try {
                await onSignOut();
              } finally {
                setSigningOut(false);
                setAccountOpen(false);
              }
            }}
          >
            Cerrar sesión
          </Btn>
        }
      >
        <div className="flex items-center gap-3 rounded-2xl bg-[#F3F8EF] p-3">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#81B64C] font-bold text-[#14210C]">
            {initials(user.name)}
          </span>
          <span className="min-w-0">
            <span className="block truncate font-bold">{user.name}</span>
            <span className="block truncate text-sm text-[#5C6B5F]">{user.email}</span>
          </span>
        </div>
      </Sheet>
    </div>
  );
}
