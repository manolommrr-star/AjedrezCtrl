"use client";

import { AlertTriangle, CheckCircle2, ChevronDown, Loader2, Search, X } from "lucide-react";
import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from "react";
import { display, fieldClass } from "@/shared/components/ui/brand";
import type { Pawn } from "@/shared/components/ui/chess-pieces";

/**
 * Piezas del panel del organizador (mobile-first), con el estilo de la página de venta:
 * verde #1F4A24 sobre #F3F8EF, formas redondas, boletos y botón principal con relieve.
 */

export const labelClass = "mb-1 block px-1 text-[13px] font-bold text-[#1F4A24]";

/* ------------------------------- botones --------------------------------- */

type Variant = "primary" | "secondary" | "dark" | "danger" | "ghost" | "whatsapp";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-[#81B64C] text-[#14210C] disabled:bg-[#C6DDB8] disabled:text-[#4A5A4D]",
  secondary: "border-2 border-[#DCE8D4] bg-white text-[#1F4A24] hover:border-[#B3D19F] active:bg-[#F3F8EF]",
  dark: "bg-[#1F4A24] text-white hover:bg-[#2F6A35] active:bg-[#173A1B]",
  danger: "border-2 border-[#F3C7C7] bg-white text-[#B91C1C] hover:bg-[#FEF2F2] active:bg-[#FEE2E2]",
  ghost: "text-[#2A6B2E] hover:bg-[#E6F2DE] active:bg-[#DCE8D4]",
  whatsapp: "bg-[#25D366] text-[#0B2E16] hover:bg-[#3BDD78] active:bg-[#1EB257]",
};
const SIZES: Record<Size, string> = {
  sm: "min-h-9 px-3.5 text-[13px]",
  md: "min-h-11 px-4 text-sm",
  lg: "min-h-12 px-5 text-base",
};

/** Mismo aspecto para botones y enlaces. */
export function btnClass(variant: Variant = "secondary", size: Size = "md", className = "") {
  const raised = variant === "primary" && size !== "sm" ? "chunky" : "transition";
  return `${display} ${raised} inline-flex cursor-pointer items-center justify-center gap-2 rounded-full text-center leading-tight font-bold disabled:cursor-not-allowed ${
    variant === "primary" ? "" : "disabled:opacity-50"
  } ${SIZES[size]} ${VARIANTS[variant]} ${className}`;
}

interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  full?: boolean;
}

export function Btn({ variant, size, loading, icon, full, className = "", children, disabled, type = "button", ...rest }: BtnProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={btnClass(variant, size, `${full ? "w-full" : ""} ${className}`)}
      {...rest}
    >
      {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : icon}
      {children}
    </button>
  );
}

/** Opción que se prende y se apaga (filtros, categorías, ritmos). */
export function Chip({ active, className = "px-3.5", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { active: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={`min-h-10 shrink-0 cursor-pointer rounded-full border-2 text-[13px] font-bold whitespace-nowrap transition active:scale-95 ${
        active ? "border-[#1F4A24] bg-[#1F4A24] text-white" : "border-[#DCE8D4] bg-white text-[#2F3D32] hover:border-[#B3D19F]"
      } ${className}`}
      {...rest}
    />
  );
}

/** Fila de opciones que se desliza en celular y se acomoda en renglones en pantallas grandes. */
export function ChipRow({ children }: { children: ReactNode }) {
  return <div className="-mx-4 flex gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] lg:mx-0 lg:flex-wrap lg:px-0">{children}</div>;
}

/* ------------------------------ contenido -------------------------------- */

export function Card({ children, className = "p-4" }: { children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-[22px] bg-white shadow-[0_1px_0_#cddfc1,0_5px_16px_rgb(31_74_36/0.08)] ${className}`}>{children}</section>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-2 flex min-h-7 items-center justify-between gap-3 px-1">
      <h2 className={`${display} text-[17px] leading-tight font-extrabold`}>{children}</h2>
      {action}
    </div>
  );
}

/** Ícono sobre círculo verde, como las piezas de los boletos. */
export function Disc({ children, tone = "dark" }: { children: ReactNode; tone?: "dark" | "soft" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full [&>svg]:h-5 [&>svg]:w-5 ${
        tone === "dark" ? "bg-[#1F4A24] text-[#A8D97C]" : "bg-[#E6F2DE] text-[#2A6B2E]"
      }`}
    >
      {children}
    </span>
  );
}

export function Avatar({ name, active = false }: { name: string; active?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`${display} grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ${
        active ? "bg-[#1F4A24] text-[#A8D97C]" : "bg-[#E6F2DE] text-[#2A6B2E]"
      }`}
    >
      {initials(name)}
    </span>
  );
}

export type Tone = "ok" | "wait" | "alert" | "muted";
const TONES: Record<Tone, string> = {
  ok: "bg-[#E6F2DE] text-[#2A6B2E]",
  wait: "bg-[#FEF3C7] text-[#92400E]",
  alert: "bg-[#FEE2E2] text-[#B91C1C]",
  muted: "bg-[#EAF2E4] text-[#5C6B5F]",
};

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <span className={`inline-block shrink-0 rounded-full px-2 py-1 text-[11px] leading-none font-bold whitespace-nowrap ${TONES[tone]}`}>
      {children}
    </span>
  );
}

/** Aviso dentro de una pantalla u hoja. */
export function Notice({ tone, children, className = "" }: { tone: Tone; children: ReactNode; className?: string }) {
  const Icon = tone === "alert" || tone === "wait" ? AlertTriangle : tone === "ok" ? CheckCircle2 : null;
  return (
    <div
      role={tone === "alert" ? "alert" : "status"}
      className={`fade-in flex gap-2.5 rounded-[18px] px-3.5 py-2.5 text-[13px] leading-snug font-semibold ${TONES[tone]} ${className}`}
    >
      {Icon && <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />}
      <div className="min-w-0 self-center break-words">{children}</div>
    </div>
  );
}

/** Pantalla sin datos todavía. */
export function EmptyState({
  piece: Piece,
  title,
  children,
  action,
}: {
  piece: typeof Pawn;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rise mx-auto flex max-w-sm flex-col items-center px-2 pt-5 text-center">
      <span className="grid h-20 w-20 place-items-center rounded-full bg-[#1F4A24] text-[#A8D97C]" aria-hidden="true">
        <Piece className="h-12 w-12" />
      </span>
      <h2 className={`${display} mt-4 text-[22px] leading-tight font-extrabold text-balance`}>{title}</h2>
      <p className="mt-1.5 text-[15px] leading-relaxed text-[#4A5A4D]">{children}</p>
      {action && <div className="mt-5 w-full">{action}</div>}
    </div>
  );
}

export function Skeleton({ rows, className }: { rows: number; className: string }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={`skeleton-shimmer rounded-[22px] ${className}`} />
      ))}
    </div>
  );
}

/** Datos de una ficha: etiqueta a la izquierda, valor a la derecha. */
export function DataList({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-[#EAF2E4] rounded-[22px] border-2 border-[#EAF2E4] text-sm">
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 px-4 py-2">
            <dt className="shrink-0 text-[#5C6B5F]">{k}</dt>
            <dd className="min-w-0 text-right font-semibold [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
    </dl>
  );
}

/** Barra de progreso simple (vendidos / cupo). */
export function Progress({ value, max, tone = "green" }: { value: number; max: number; tone?: "green" | "light" }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <span
      className={`block h-2 w-full overflow-hidden rounded-full ${tone === "light" ? "bg-white/15" : "bg-[#E1EDD8]"}`}
      role="progressbar"
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
    >
      <span className="block h-full rounded-full bg-[#81B64C] transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </span>
  );
}

/* ------------------------------- campos ---------------------------------- */

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="relative block min-w-0 flex-1">
      <span className="sr-only">Buscar jugador</span>
      <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-[#5C6B5F]" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        enterKeyHint="search"
        className={`${fieldClass} pr-11 pl-11 [&::-webkit-search-cancel-button]:hidden`}
      />
      {value && (
        <button
          type="button"
          aria-label="Borrar búsqueda"
          onClick={() => onChange("")}
          className="absolute top-1/2 right-1.5 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#5C6B5F] active:bg-[#E6F2DE]"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      )}
    </label>
  );
}

export function Select({ className = "", ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="relative block">
      <select className={`${fieldClass} cursor-pointer appearance-none truncate pr-10 ${className}`} {...rest} />
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 h-5 w-5 -translate-y-1/2 text-[#2A6B2E]" />
    </span>
  );
}

/** Selector de una sola opción (2 columnas en celular, 4 en pantallas grandes). */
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
    <div
      role="radiogroup"
      aria-label={name}
      className={`grid grid-cols-2 gap-1 rounded-[24px] bg-[#EAF2E4] p-1 ${options.length > 2 ? "sm:grid-cols-4" : ""}`}
    >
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
            className={`min-h-10 cursor-pointer rounded-full px-2 text-[13px] font-bold transition disabled:opacity-60 ${
              active ? "bg-[#1F4A24] text-white" : "text-[#4A5A4D] hover:bg-white/60"
            }`}
          >
            {labels?.[o] ?? o}
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------- hojas ---------------------------------- */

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
  const titleId = useId();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      // Con una hoja encima de otra, Escape solo cierra la de arriba.
      const dialogs = document.querySelectorAll('[role="dialog"]');
      if (e.key === "Escape" && dialogs[dialogs.length - 1] === ref.current) onClose();
    };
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
    <div
      ref={ref}
      className="fixed inset-0 z-[60] flex items-end justify-center text-left text-[#1C2B1F] sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button type="button" aria-label="Cerrar" tabIndex={-1} onClick={onClose} className="fade-in absolute inset-0 cursor-default bg-[#14210C]/60" />
      <div className="sheet-up relative flex max-h-[92dvh] w-full flex-col rounded-t-[30px] bg-white sm:max-w-md sm:rounded-[30px]">
        <div className="flex shrink-0 items-center justify-between gap-3 px-5 pt-4 pb-3">
          <h2 id={titleId} className={`${display} line-clamp-2 min-w-0 text-xl leading-tight font-extrabold break-words`}>
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#E6F2DE] text-[#1F4A24] transition active:scale-90"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 ${footer ? "pb-4" : "pb-[max(env(safe-area-inset-bottom),20px)]"}`}>
          {children}
        </div>
        {footer && <div className="shrink-0 px-5 pt-1.5 pb-[max(env(safe-area-inset-bottom),18px)]">{footer}</div>}
      </div>
    </div>
  );
}

/** Acciones fijas al pie (formulario del torneo). El contenido debe dejar espacio abajo. */
export function ActionBar({ children }: { children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-30 bg-linear-to-t from-[#F3F8EF] from-75% to-transparent px-4 pt-5 pb-[max(env(safe-area-inset-bottom),16px)] lg:left-[264px] lg:pb-6">
      <div className="mx-auto flex max-w-2xl gap-3">{children}</div>
    </div>
  );
}

/* ------------------------------- formatos -------------------------------- */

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

export const ATTENDANCE_LABEL: Record<string, string> = {
  Presente: "Llegó",
  Pendiente: "Por llegar",
  Ausente: "No vino",
  Retirado: "Retirado",
};
