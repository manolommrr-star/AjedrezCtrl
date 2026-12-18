import { Check } from "lucide-react";
import { Gabarito } from "next/font/google";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { TournamentCategory } from "@/core/types/supabase";
import { Bishop, King, Knight, Pawn, Queen, Rook } from "./chess-pieces";
import "./purchase.css";

const gabarito = Gabarito({ subsets: ["latin"], weight: ["700", "800", "900"] });
/** Títulos, precios y botones de la página de compra. */
export const display = gabarito.className;

export const inputClass =
  "h-14 w-full rounded-full border-2 border-[#DCE8D4] bg-white px-5 text-base text-[#1C2B1F] outline-none transition placeholder:text-[#7F9384] hover:border-[#B3D19F] focus:border-[#81B64C] focus:ring-4 focus:ring-[#81B64C]/20";

export const linkClass = "font-bold text-[#2A6B2E] underline-offset-4 hover:underline";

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

/** Quién puede entrar, sin repetir lo que ya dice el nombre de la categoría. */
export function ageLabel(cat: TournamentCategory): string {
  const min = cat.min_age;
  const max = cat.max_age;
  const age = min && max ? `${min} a ${max} años` : max ? `Hasta ${max} años` : min ? `Desde ${min} años` : "Todas las edades";
  const group = cat.age_filter === "Femenil" || cat.age_filter === "Mixta" ? cat.age_filter : null;
  return group && !cat.name.toLowerCase().includes(group.toLowerCase()) ? `${group}, ${age.toLowerCase()}` : age;
}

const PIECES: Record<TournamentCategory["age_filter"], typeof Rook> = {
  "Sub-8": Pawn,
  "Sub-10": Pawn,
  "Sub-12": Bishop,
  "Sub-14": Bishop,
  "Sub-16": Knight,
  "Sub-18": Knight,
  "Sub-20": Rook,
  Femenil: Queen,
  Veterano: King,
  Libre: Rook,
  Mixta: Rook,
  Personalizado: Rook,
};

/** Retrasa la entrada de cada elemento de una lista. */
export const order = (i: number) => ({ "--i": i }) as CSSProperties;

/* -------------------------------- piezas --------------------------------- */

export function BrandMark({ dark = false }: { dark?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="grid h-9 w-9 place-items-center rounded-full bg-[#81B64C] text-[#14210C]" aria-hidden="true">
        <Knight className="h-6 w-6" />
      </div>
      <p className={`${display} text-lg ${dark ? "text-[#1C2B1F]" : "text-white"}`}>AjedrezCtrl</p>
    </div>
  );
}

/**
 * Boleto de una categoría: a la izquierda quién juega y a la derecha el talón.
 * Es el mismo en la lista, mientras se compra y al pasar de un paso a otro.
 */
export function CategoryTicket({
  cat,
  children,
  stub,
  muted = false,
}: {
  cat: TournamentCategory;
  children: ReactNode;
  stub: ReactNode;
  muted?: boolean;
}) {
  const Piece = PIECES[cat.age_filter] ?? Rook;
  return (
    <span className={`ticket-cut flex min-h-[84px] w-full overflow-hidden rounded-[26px] ${muted ? "bg-[#F9FCF7]" : "bg-white"}`}>
      <span className="flex min-w-0 flex-1 items-center gap-3 py-3 pr-4 pl-3.5">
        <span
          aria-hidden="true"
          className={`grid h-12 w-12 shrink-0 place-items-center rounded-full ${
            muted ? "bg-[#EAF2E4] text-[#A5B79B]" : "bg-[#1F4A24] text-[#A8D97C]"
          }`}
        >
          <Piece className="h-7 w-7" />
        </span>
        <span className="min-w-0 flex-1">{children}</span>
      </span>
      <span
        className={`ticket-stub relative flex shrink-0 flex-col items-center justify-center px-2 text-center ${
          muted ? "bg-[#EAF2E4] text-[#5C6B5F]" : "bg-[#D5EAC5] text-[#1F4A24]"
        }`}
      >
        {stub}
      </span>
    </span>
  );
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

/** Progreso de la compra: un peón que salta de paso en paso y corona cuando el boleto ya es válido. */
export function PawnTrack({ steps, current, crowned }: { steps: string[]; current: number; crowned: boolean }) {
  const last = steps.length - 1;
  const at = (i: number) => `${((i + 0.5) / steps.length) * 100}%`;
  return (
    <div className="relative pt-[62px]">
      <div aria-hidden="true" className="absolute inset-x-0 top-[30px]">
        <div className="absolute -top-1 h-2 rounded-full bg-[#D5E5CA]" style={{ left: at(0), right: at(0) }} />
        <div
          className="track-move absolute -top-1 h-2 rounded-full bg-[#81B64C]"
          style={{ left: at(0), width: `${(current / steps.length) * 100}%` }}
        />
        {steps.slice(0, last).map((label, i) => (
          <span
            key={label}
            style={{ left: at(i) }}
            className={`absolute -top-2 h-4 w-4 -translate-x-1/2 rounded-full border-[3px] border-[#F3F8EF] transition-colors delay-300 ${
              i <= current ? "bg-[#81B64C]" : "bg-[#B9CFAB]"
            }`}
          />
        ))}
        {/* La meta: una dama que espera al peón. */}
        <span
          style={{ left: at(last) }}
          className="absolute -top-[22px] grid h-11 w-11 -translate-x-1/2 place-items-center rounded-full border-2 border-dashed border-[#A5C293] bg-[#E6F2DE] text-[#8FB079]"
        >
          <Queen className="h-6 w-6" />
        </span>
        <span className="track-move absolute -top-[26px] z-20 block h-[52px] w-[52px] -translate-x-1/2" style={{ left: at(current) }}>
          <span key={current} className={`relative block h-full w-full ${current > 0 ? "pawn-hop" : "pop"}`}>
            {crowned ? (
              <Crowning />
            ) : (
              <span className="grid h-full w-full place-items-center rounded-full bg-[#1F4A24] text-[#A8D97C] shadow-[0_4px_0_#14210C33,0_8px_14px_-4px_#1F4A2480]">
                <Pawn className="h-8 w-8" />
              </span>
            )}
          </span>
        </span>
      </div>
      <ol className="flex" aria-label="Progreso de compra">
        {steps.map((label, i) => (
          <li
            key={label}
            aria-current={i === current ? "step" : undefined}
            className={`flex-1 text-center text-[13px] font-bold ${i <= current ? "text-[#1F4A24]" : "text-[#5C6B5F]"}`}
          >
            {label}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** El peón se eleva, gira y se convierte en dama entre casillas que salen volando. */
function Crowning() {
  return (
    <>
      <span className="crown-ring absolute inset-0 rounded-full border-4 border-[#81B64C]" />
      {Array.from({ length: 14 }, (_, i) => (
        <span
          key={i}
          style={{ "--a": `${(i * 360) / 14}deg`, "--d": i % 2 ? "-92px" : "-70px" } as CSSProperties}
          className={`crown-spark absolute top-1/2 left-1/2 -mt-1.5 -ml-1.5 h-3 w-3 rounded-[3px] ${
            ["bg-[#81B64C]", "bg-[#1F4A24]", "bg-[#A8D97C]"][i % 3]
          }`}
        />
      ))}
      <span className="crown-body absolute inset-0 rounded-full bg-[#81B64C] shadow-[0_4px_0_#4F7F2A,0_10px_18px_-4px_#1F4A2480]">
        <span className="crown-pawn absolute inset-0 grid place-items-center text-[#A8D97C]">
          <Pawn className="h-8 w-8" />
        </span>
        <span className="crown-queen absolute inset-0 grid place-items-center text-[#14210C]">
          <Queen className="h-9 w-9" />
        </span>
      </span>
    </>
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
