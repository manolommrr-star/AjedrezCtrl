"use client";

import { Loader2, X } from "lucide-react";
import { useEffect, type ButtonHTMLAttributes, type ReactNode } from "react";

/**
 * Piezas visuales del panel del organizador (mobile-first).
 * Misma paleta que la página de compra: encabezado #1F4A24, fondo #F3F8EF,
 * verde #81B64C. Botones de 48px+ y textos de 16px en campos (sin zoom en iOS).
 */

export const C = {
  ink: "#1C2B1F",
  dark: "#1F4A24",
  page: "#F3F8EF",
  line: "#DCE8D4",
  muted: "#5C6B5F",
  green: "#81B64C",
  greenDark: "#2A6B2E",
  greenSoft: "#E6F2DE",
};

export const inputClass =
  "h-12 w-full rounded-xl border border-[#DCE8D4] bg-white px-3.5 text-base text-[#1C2B1F] outline-none transition placeholder:text-[#7F9384] focus:border-[#81B64C] focus:ring-2 focus:ring-[#81B64C]/25 disabled:opacity-60";

export const labelClass = "mb-1.5 block text-[13px] font-semibold text-[#2F3D32]";

type Variant = "primary" | "secondary" | "dark" | "danger" | "ghost";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-[#81B64C] text-[#14210C] active:bg-[#6A9A3D] hover:bg-[#76A945]",
  secondary: "border border-[#DCE8D4] bg-white text-[#1C2B1F] active:bg-[#F3F8EF] hover:bg-[#F7FBF4]",
  dark: "bg-[#1F4A24] text-white active:bg-[#173A1B] hover:bg-[#173A1B]",
  danger: "border border-[#F3C7C7] bg-white text-[#B91C1C] active:bg-[#FEE2E2] hover:bg-[#FEF2F2]",
  ghost: "text-[#2F3D32] active:bg-black/5 hover:bg-black/5",
};

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: "md" | "lg" | "sm";
  loading?: boolean;
  icon?: ReactNode;
  full?: boolean;
}

export function Btn({
  variant = "secondary",
  size = "md",
  loading,
  icon,
  full,
  className = "",
  children,
  disabled,
  type = "button",
  ...rest
}: BtnProps) {
  const sizeClass =
    size === "lg"
      ? "min-h-14 px-5 text-base rounded-2xl"
      : size === "sm"
        ? "min-h-10 px-3 text-sm rounded-xl"
        : "min-h-12 px-4 text-[15px] rounded-xl";
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`inline-flex cursor-pointer items-center justify-center gap-2 font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${sizeClass} ${VARIANTS[variant]} ${full ? "w-full" : ""} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-[#DCE8D4] bg-white p-4 shadow-[0_1px_2px_rgba(31,74,36,0.05)] ${className}`}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex items-end justify-between gap-3 px-1">
      <h2 className="text-[13px] font-bold tracking-wide text-[#5C6B5F] uppercase">{children}</h2>
      {action}
    </div>
  );
}

/** Barra de progreso simple (vendidos / cupo). */
export function Progress({ value, max, tone = "green" }: { value: number; max: number; tone?: "green" | "light" }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div
      className={`h-2 w-full overflow-hidden rounded-full ${tone === "light" ? "bg-white/15" : "bg-[#EAF2E4]"}`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <div className="h-full rounded-full bg-[#81B64C] transition-[width]" style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * Hoja inferior en celular / diálogo centrado en escritorio.
 * Se cierra con Escape, la X o tocando el fondo.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label="Cerrar"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-[#1F4A24]/55"
      />
      <div className="relative flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:max-w-lg sm:rounded-3xl">
        <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-[#DCE8D4] sm:hidden" />
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-3 pb-2 sm:pt-5">
          <h2 className="min-w-0 truncate text-lg font-bold text-[#1C2B1F]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#F3F8EF] text-[#2F3D32] active:bg-[#DCE8D4]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-[#EAF2E4] px-5 pt-3 pb-[max(env(safe-area-inset-bottom),16px)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Barra de acción fija sobre la navegación inferior (celular) o al pie (escritorio).
 * El contenido debe dejar espacio con `pb-40` cuando se usa.
 */
export function ActionBar({ children, aboveTabs = true }: { children: ReactNode; aboveTabs?: boolean }) {
  return (
    <div
      className={`fixed inset-x-0 z-30 border-t border-[#DCE8D4] bg-[#F3F8EF]/95 px-4 pt-3 pb-3 backdrop-blur lg:left-[248px] lg:bottom-0 lg:pb-4 ${
        aboveTabs ? "bottom-[calc(64px+env(safe-area-inset-bottom))]" : "bottom-0 pb-[max(env(safe-area-inset-bottom),12px)]"
      }`}
    >
      <div className="mx-auto flex max-w-3xl gap-2.5">{children}</div>
    </div>
  );
}

export function formatMoney(n: number): string {
  return `$${Math.round(n).toLocaleString("es-MX")}`;
}

export function initials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join("")
    .toUpperCase();
}

export function formatEventDate(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Fecha por definir";
  const day = d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
  const time = d.toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time}`;
}

/** Selector de opciones en botones (2 columnas en celular, 4 en pantallas grandes). */
export function Segmented<T extends string>({
  value,
  options,
  labels,
  onChange,
  disabled,
  name,
}: {
  value: T;
  options: T[];
  labels?: Record<string, string>;
  onChange: (v: T) => void;
  disabled?: boolean;
  name: string;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F3F8EF] p-1.5 sm:grid-cols-4">
      {options.map((o) => {
        const active = o === value;
        return (
          <button
            key={o}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => !active && onChange(o)}
            className={`min-h-11 cursor-pointer rounded-xl px-2 text-sm font-bold transition disabled:opacity-60 ${
              active ? "bg-white text-[#1C2B1F] shadow-sm" : "text-[#5C6B5F]"
            }`}
          >
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

export const ATTENDANCE_LABEL: Record<string, string> = {
  Presente: "Llegó",
  Pendiente: "Por llegar",
  Ausente: "No vino",
  Retirado: "Retirado",
};
