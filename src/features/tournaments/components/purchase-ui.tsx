import { Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { TournamentCategory } from "@/core/types/supabase";
import { CategoryTicket, display, linkClass, order } from "@/shared/components/ui/brand";
import "./purchase.css";

/* ------------------------------- helpers --------------------------------- */

export function formatMoney(value: number): string {
  return `$${value.toLocaleString("es-MX")}`;
}

export function formatPrice(value: number): string {
  return value > 0 ? formatMoney(value) : "Gratis";
}

export function spotsLeft(cat: TournamentCategory): number {
  return Math.max(0, (cat.spots_total || 0) - (cat.spots_taken || 0));
}

/** El boleto elegido, que se va llenando con los datos del comprador. */
export function DraftTicket({
  cat,
  lines,
  onChange,
}: {
  cat: TournamentCategory | null;
  lines: string[];
  onChange: () => void;
}) {
  if (!cat) return null;
  return (
    <div className="ticket-shadow" style={{ viewTransitionName: "ticket" }}>
      <CategoryTicket
        cat={cat}
        stub={
          <>
            <span className={`${display} text-[22px] leading-none font-extrabold`}>{formatPrice(cat.price_mxn)}</span>
            <button
              type="button"
              onClick={onChange}
              className="-mb-2 min-h-9 cursor-pointer text-[13px] font-bold underline underline-offset-4"
            >
              Cambiar
            </button>
          </>
        }
      >
        <span className={`${display} line-clamp-2 text-[17px] leading-tight font-bold break-words max-[359px]:text-[15px]`}>{cat.name}</span>
        {lines.filter(Boolean).map((line, i) => (
          <span key={i} className="fade-in mt-0.5 block truncate text-[13px] text-[#4A5A4D]">
            {line}
          </span>
        ))}
      </CategoryTicket>
    </div>
  );
}

/** Seis casillas sobre un solo campo, para que funcione el autocompletado del código. */
export function CodeCells({ value, length, busy, children }: { value: string; length: number; busy: boolean; children: ReactNode }) {
  return (
    <div className="relative">
      <div aria-hidden="true" className={`flex gap-2 ${busy ? "waiting" : ""}`}>
        {Array.from({ length }, (_, i) => (
          <span
            key={i}
            className={`${display} grid h-16 flex-1 place-items-center rounded-[20px] border-2 text-[28px] font-extrabold transition-colors duration-200 ${
              value[i]
                ? "border-[#1F4A24] bg-[#1F4A24] text-white"
                : i === value.length
                  ? "border-[#81B64C] bg-white ring-4 ring-[#81B64C]/20"
                  : "border-[#DCE8D4] bg-white"
            }`}
          >
            {value[i] && <span className="pop">{value[i]}</span>}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

/** Tablero de casillas que se levanta y descubre el QR recién comprado. */
export function BoardCover() {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 grid grid-cols-6 grid-rows-6 overflow-hidden rounded-[20px]">
      {Array.from({ length: 36 }, (_, i) => {
        const diagonal = (i % 6) + Math.floor(i / 6);
        return <span key={i} style={order(diagonal)} className={`uncover ${diagonal % 2 ? "bg-[#81B64C]" : "bg-[#1F4A24]"}`} />;
      })}
    </span>
  );
}

export function Field({
  id,
  label,
  aside,
  asideTone = "ok",
  link,
  done = false,
  children,
}: {
  id: string;
  label: string;
  aside?: string;
  asideTone?: "ok" | "error";
  link?: { href: string; label: string };
  /** Muestra la palomita de dato correcto. */
  done?: boolean;
  children: ReactNode;
}) {
  const error = Boolean(aside) && asideTone === "error";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 px-1">
        <label htmlFor={id} className="shrink-0 text-sm font-bold text-[#1F4A24]">
          {label}
        </label>
        {aside && !error ? (
          <span id={`${id}-hint`} className="fade-in truncate text-[13px] font-medium text-[#2A6B2E]">
            {aside}
          </span>
        ) : link && !error ? (
          <a href={link.href} target="_blank" rel="noopener noreferrer" className={`truncate text-[13px] ${linkClass}`}>
            {link.label}
          </a>
        ) : null}
      </div>
      <div className="relative">
        {children}
        {done && (
          <span
            aria-hidden="true"
            className="pop pointer-events-none absolute top-1/2 right-4 -mt-3 grid h-6 w-6 place-items-center rounded-full bg-[#81B64C] text-[#14210C]"
          >
            <Check className="h-4 w-4" strokeWidth={3} />
          </span>
        )}
      </div>
      {error && (
        <p id={`${id}-hint`} role="alert" className="fade-in mt-1.5 px-1 text-[13px] leading-snug font-semibold text-[#B91C1C]">
          {aside}
        </p>
      )}
    </div>
  );
}

/** Que el botón fijo de abajo no tape el aviso. */
const showError = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest", behavior: "smooth" });

export function ErrorText({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p key={message} ref={showError} role="alert" className="shake mt-3 scroll-mb-28 rounded-[20px] bg-[#FEE2E2] px-4 py-3 text-sm font-semibold text-[#B91C1C]">
      {message}
    </p>
  );
}

export function PrivacyNote() {
  return (
    <p className="px-1 pt-2 text-[13px] leading-snug text-[#5C6B5F]">
      Consulta cómo usamos tus datos en el{" "}
      <Link href="/privacidad/" target="_blank" className={linkClass}>
        aviso de privacidad
      </Link>
      .
    </p>
  );
}

/** Acción principal, siempre a la mano al final de la pantalla. */
export function BottomBar({ children }: { children: ReactNode }) {
  const hasContent = Array.isArray(children) ? children.some(Boolean) : Boolean(children);
  if (!hasContent) return null;
  return (
    <div className="sticky bottom-0 z-10 mt-auto bg-linear-to-t from-[#F3F8EF] from-75% to-transparent">
      <div className="mx-auto max-w-md px-4 pt-5 pb-[max(env(safe-area-inset-bottom),18px)]">{children}</div>
    </div>
  );
}

export function PrimaryButton({
  form,
  onClick,
  disabled,
  busy,
  children,
}: {
  form?: string;
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={form ? "submit" : "button"}
      form={form}
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy}
      className={`chunky ${display} inline-flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#81B64C] px-5 text-lg font-bold text-[#14210C] disabled:cursor-not-allowed disabled:bg-[#C6DDB8] disabled:text-[#4A5A4D]`}
    >
      {children}
    </button>
  );
}
