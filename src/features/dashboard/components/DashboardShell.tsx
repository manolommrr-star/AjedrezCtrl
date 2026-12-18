"use client";

import { ClipboardCheck, LogOut, Settings, Trophy, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { DashboardSection } from "@/core/types/supabase";
import { Avatar, Btn, Sheet } from "@/features/dashboard/components/ui";
import { BrandMark, display } from "@/shared/components/ui/brand";
import { Bishop, Knight, Queen, Rook } from "@/shared/components/ui/chess-pieces";

const NAV: { id: DashboardSection; label: string; icon: typeof Trophy; piece: typeof Knight }[] = [
  { id: "torneos", label: "Torneo", icon: Trophy, piece: Knight },
  { id: "administracion", label: "Administración", icon: Users, piece: Queen },
  { id: "asistencia", label: "Asistencia", icon: ClipboardCheck, piece: Rook },
  { id: "configuracion", label: "Ajustes", icon: Settings, piece: Bishop },
];

interface DashboardShellProps {
  active: DashboardSection;
  onNavigate: (section: DashboardSection) => void;
  title: string;
  subtitle?: string | null;
  /** Portada del torneo: ocupa el encabezado en lugar del título. */
  hero?: ReactNode;
  user: { name: string; email: string };
  onSignOut: () => Promise<void> | void;
  playersCount?: number;
  /** Oculta la navegación inferior (p. ej. mientras se edita un formulario). */
  hideNav?: boolean;
  children: ReactNode;
}

/**
 * Estructura del panel: encabezado verde y navegación flotante en celular;
 * barra lateral verde en escritorio (lg+). Cada sección tiene su pieza.
 */
export function DashboardShell({
  active,
  onNavigate,
  title,
  subtitle,
  hero,
  user,
  onSignOut,
  playersCount,
  hideNav = false,
  children,
}: DashboardShellProps) {
  const [accountOpen, setAccountOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const Piece = NAV.find((n) => n.id === active)?.piece ?? Knight;

  const badge = (id: DashboardSection) =>
    id === "administracion" && playersCount ? (playersCount > 99 ? "99+" : String(playersCount)) : null;

  return (
    <div className="min-h-dvh bg-[#F3F8EF] text-[#1C2B1F]">
      {/* --------------------------- escritorio --------------------------- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] flex-col overflow-hidden rounded-r-[40px] bg-[#1F4A24] px-4 py-7 text-white lg:flex">
        <Knight className="pointer-events-none absolute -bottom-10 -left-12 h-[330px] w-[278px] text-[#2B6131]" />
        <div className="relative px-2">
          <BrandMark />
        </div>
        <nav aria-label="Menú principal" className="relative mt-10 flex flex-col gap-1.5">
          {NAV.map(({ id, label, icon: Icon }) => {
            const isActive = active === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-full px-5 text-[15px] font-bold transition ${
                  isActive ? "bg-[#D5EAC5] text-[#1F4A24]" : "text-[#DCE8D4] hover:bg-white/10"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" />
                {label}
                {badge(id) && (
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums ${isActive ? "bg-[#1F4A24] text-white" : "bg-white/15"}`}>
                    {badge(id)}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={() => setAccountOpen(true)}
          className="relative mt-auto flex cursor-pointer items-center gap-3 rounded-full bg-[#1F4A24]/85 p-2 pr-4 text-left transition hover:bg-[#2F6A35]"
        >
          <Avatar name={user.name} />
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{user.name}</span>
            <span className="block truncate text-xs text-[#C6DDB8]">{user.email}</span>
          </span>
        </button>
      </aside>

      <div className="lg:pl-[264px]">
        <div className="mx-auto lg:max-w-6xl lg:px-10">
          {/* --------------------------- encabezado --------------------------- */}
          <header
            className={`relative overflow-hidden rounded-b-[28px] bg-[#1F4A24] text-white ${
              hero ? "lg:mt-8 lg:rounded-[36px]" : "lg:overflow-visible lg:rounded-none lg:bg-transparent lg:text-[#1C2B1F]"
            }`}
          >
            <Piece
              key={active}
              className={`rise pointer-events-none absolute text-[#2B6131] ${
                hero
                  ? "right-8 top-[64px] h-[168px] w-[142px] lg:top-auto lg:right-16 lg:-bottom-12 lg:h-[270px] lg:w-[227px]"
                  : // A la izquierda del botón de la cuenta, para que no la tape.
                    "right-[88px] -bottom-4 h-[80px] w-[68px] lg:hidden"
              }`}
            />
            <div className={`relative px-5 pt-[max(env(safe-area-inset-top),12px)] ${hero ? "pb-4 lg:p-7" : "pb-3 lg:px-0 lg:pt-8 lg:pb-0"}`}>
              <div className={`flex min-h-12 items-center justify-between gap-3 ${hero ? "lg:hidden" : ""}`}>
                {hero ? (
                  <BrandMark />
                ) : (
                  <div className="min-w-0">
                    <h1 className={`${display} text-[24px] leading-tight font-extrabold lg:text-[32px]`}>{title}</h1>
                    {subtitle && (
                      <p className="truncate text-[13px] leading-snug font-medium text-[#C6DDB8] lg:text-[15px] lg:text-[#4A5A4D]">{subtitle}</p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setAccountOpen(true)}
                  aria-label="Mi cuenta"
                  className="shrink-0 cursor-pointer rounded-full transition active:scale-95 lg:hidden"
                >
                  <Avatar name={user.name} />
                </button>
              </div>
              {hero}
            </div>
          </header>

          <main
            className={`mx-auto max-w-2xl px-4 pt-4 lg:max-w-none lg:px-0 lg:pt-5 lg:pb-12 ${
              hideNav ? "pb-28" : "pb-[calc(88px+env(safe-area-inset-bottom))]"
            }`}
          >
            {children}
          </main>
        </div>
      </div>

      {/* --------------------------- celular --------------------------- */}
      {!hideNav && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-20 bg-linear-to-t from-[#F3F8EF] to-transparent lg:hidden"
          />
          <nav
            aria-label="Navegación"
            className="fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),12px)] z-40 mx-auto max-w-md rounded-full bg-[#1F4A24] p-1 shadow-[0_10px_24px_-6px_rgb(31_74_36/0.55)] lg:hidden"
          >
            <ul className="grid grid-cols-[1fr_1.4fr_1.1fr_1fr]">
              {NAV.map(({ id, label, icon: Icon }) => {
                const isActive = active === id;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(id)}
                      aria-current={isActive ? "page" : undefined}
                      className={`relative flex h-12 w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full text-[11px] leading-none font-bold transition ${
                        isActive ? "bg-[#D5EAC5] text-[#1F4A24]" : "text-[#DCE8D4] active:bg-white/10"
                      }`}
                    >
                      <Icon className="h-5 w-5" />
                      {label}
                      {badge(id) && (
                        <span className="absolute top-0.5 left-1/2 ml-2 min-w-[18px] rounded-full bg-[#81B64C] px-1 text-center text-[10px] leading-4 text-[#14210C] tabular-nums">
                          {badge(id)}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </>
      )}

      {/* ------------------------------ cuenta ------------------------------ */}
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
        <div className="flex items-center gap-3 rounded-[22px] bg-[#F3F8EF] p-3">
          <Avatar name={user.name} active />
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-bold">{user.name}</span>
            <span className="block truncate text-sm text-[#5C6B5F]">{user.email}</span>
          </span>
        </div>
      </Sheet>
    </div>
  );
}
