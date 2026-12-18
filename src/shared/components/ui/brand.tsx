import { Gabarito } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import type { TournamentCategory } from "@/core/types/supabase";
import { Bishop, King, Knight, Pawn, Queen, Rook } from "./chess-pieces";
import "./brand.css";

/* Piezas visuales que comparten la página de venta y el panel del organizador. */

const gabarito = Gabarito({ subsets: ["latin"], weight: ["700", "800", "900"] });
/** Títulos, precios y botones. */
export const display = gabarito.className;

const fieldBase =
  "w-full rounded-full border-2 border-[#DCE8D4] bg-white text-base text-[#1C2B1F] outline-none transition placeholder:text-[#7F9384] hover:border-[#B3D19F] focus:border-[#81B64C] focus:ring-4 focus:ring-[#81B64C]/20";
export const inputClass = `h-14 px-5 ${fieldBase}`;
/** Campo del panel, más bajo para que quepa más en pantalla. */
export const fieldClass = `h-12 px-4 ${fieldBase}`;

export const linkClass = "font-bold text-[#2A6B2E] underline-offset-4 hover:underline";

/** Quién puede entrar, sin repetir lo que ya dice el nombre de la categoría. */
export function ageLabel(cat: TournamentCategory): string {
  const min = cat.min_age;
  const max = cat.max_age;
  const age = min && max ? `${min} a ${max} años` : max ? `Hasta ${max} años` : min ? `Desde ${min} años` : "Todas las edades";
  const group = cat.age_filter === "Femenil" || cat.age_filter === "Mixta" ? cat.age_filter : null;
  return group && !cat.name.toLowerCase().includes(group.toLowerCase()) ? `${group}, ${age.toLowerCase()}` : age;
}

/** Pieza que representa a cada categoría según su edad. */
export const PIECES: Record<string, typeof Rook> = {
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

/** Toma el color de texto de donde se use. */
export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#81B64C] text-[#14210C]" aria-hidden="true">
        <Knight className="h-6 w-6" />
      </span>
      {!compact && <span className={`${display} text-lg`}>AjedrezCtrl</span>}
    </span>
  );
}

/** Forma de boleto: contenido a la izquierda y talón desprendible a la derecha. */
export function Ticket({
  children,
  stub,
  tone = "light",
  compact = false,
  stubWidth = compact ? 84 : undefined,
}: {
  children: ReactNode;
  stub: ReactNode;
  tone?: "light" | "muted" | "dark";
  /** Versión baja, para las listas del panel. */
  compact?: boolean;
  /** Ancho del talón en px (por defecto 104; 84 si es compacto). */
  stubWidth?: number;
}) {
  const [body, end] = {
    light: ["bg-white", "bg-[#D5EAC5] text-[#1F4A24]"],
    muted: ["bg-[#F9FCF7]", "bg-[#EAF2E4] text-[#5C6B5F]"],
    dark: ["bg-[#1F4A24] text-white", "bg-[#D5EAC5] text-[#1F4A24]"],
  }[tone];
  return (
    <span
      className={`ticket-cut flex w-full overflow-hidden ${compact ? "min-h-[62px] rounded-[22px]" : "min-h-[84px] rounded-[26px]"} ${body}`}
      style={stubWidth ? ({ "--stub": `${stubWidth}px` } as CSSProperties) : undefined}
    >
      <span className={`flex min-w-0 flex-1 items-center ${compact ? "gap-2.5 py-2 pr-4 pl-2.5" : "gap-3 py-3 pr-4 pl-3.5"}`}>{children}</span>
      <span className={`ticket-stub relative flex shrink-0 flex-col items-center justify-center px-2 text-center ${end}`}>{stub}</span>
    </span>
  );
}

/**
 * Boleto de una categoría: a la izquierda quién juega y a la derecha el talón.
 * Es el mismo en la venta, mientras se compra y en el panel.
 */
export function CategoryTicket({
  cat,
  children,
  stub,
  muted = false,
  compact = false,
}: {
  cat: TournamentCategory;
  children: ReactNode;
  stub: ReactNode;
  muted?: boolean;
  compact?: boolean;
}) {
  const Piece = PIECES[cat.age_filter] ?? Rook;
  return (
    <Ticket tone={muted ? "muted" : "light"} compact={compact} stub={stub}>
      <span
        aria-hidden="true"
        className={`grid shrink-0 place-items-center rounded-full ${compact ? "h-10 w-10" : "h-12 w-12"} ${
          muted ? "bg-[#EAF2E4] text-[#A5B79B]" : "bg-[#1F4A24] text-[#A8D97C]"
        }`}
      >
        <Piece className={compact ? "h-6 w-6" : "h-7 w-7"} />
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </Ticket>
  );
}

/** Progreso por pasos: un peón que salta de paso en paso hacia la dama. */
export function PawnTrack({ steps, current, label = "Progreso de compra" }: { steps: string[]; current: number; label?: string }) {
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
        {steps.slice(0, last).map((step, i) => (
          <span
            key={step}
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
            <span className="grid h-full w-full place-items-center rounded-full bg-[#1F4A24] text-[#A8D97C] shadow-[0_4px_0_#14210C33,0_8px_14px_-4px_#1F4A2480]">
              <Pawn className="h-8 w-8" />
            </span>
          </span>
        </span>
      </div>
      <ol className="flex" aria-label={label}>
        {steps.map((step, i) => (
          <li
            key={step}
            aria-current={i === current ? "step" : undefined}
            className={`flex-1 text-center text-[13px] font-bold ${i <= current ? "text-[#1F4A24]" : "text-[#5C6B5F]"}`}
          >
            {step}
          </li>
        ))}
      </ol>
    </div>
  );
}
