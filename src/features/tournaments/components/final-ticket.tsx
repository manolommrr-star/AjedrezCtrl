import { Check, Download } from "lucide-react";
import { useEffect, type CSSProperties } from "react";
import { Pawn, Queen } from "./chess-pieces";
import { BoardCover, PrimaryButton, display } from "./purchase-ui";

/** La escena termina con su animación (`promo-scene`, en purchase.css); esto es solo por si nunca corre. */
const PROMOTION_LIMIT_MS = 9000;

/** Pantalla breve al volver de Mercado Pago, mientras se confirma el pago. */
export function ReturnWait() {
  return (
    <div role="status" className="purchase grid h-dvh place-items-center bg-[#1F4A24] px-6 text-center text-white">
      <div>
        <Pawn className="waiting mx-auto h-20 w-20 text-[#A8D97C]" />
        <p className={`${display} mt-5 text-2xl font-extrabold`}>Confirmando tu pago…</p>
      </div>
    </div>
  );
}

/**
 * El peón llega a la última fila, la cámara se acerca, se corona y la pantalla
 * atraviesa a la dama hasta el boleto, que ya está debajo. Un toque la salta.
 */
export function Promotion({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, PROMOTION_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [onDone]);

  return (
    <div
      aria-hidden="true"
      onClick={onSkip}
      onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}
      className="promo fixed inset-0 z-40 cursor-pointer overflow-hidden bg-[#1F4A24]"
    >
      <div className="promo-camera absolute top-1/2 left-1/2">
        <span className="promo-board absolute" />
        <span className="absolute -top-9 -left-9 grid h-[72px] w-[72px] place-items-center bg-[#81B64C]/25 text-[#A8D97C]">
          <Queen className="promo-ghost h-9 w-9" />
        </span>
        <span className="promo-ring absolute -top-[26px] -left-[26px] h-[52px] w-[52px] rounded-full border-4 border-[#A8D97C]" />
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            style={{ "--a": `${i * 20}deg`, "--d": i % 2 ? "-72px" : "-52px" } as CSSProperties}
            className={`promo-spark absolute -top-[5px] -left-[5px] h-2.5 w-2.5 rounded-[2px] ${
              ["bg-[#81B64C]", "bg-white", "bg-[#A8D97C]"][i % 3]
            }`}
          />
        ))}
        <span className="promo-hop absolute -top-[26px] -left-[26px] block h-[52px] w-[52px]">
          <span className="promo-body absolute inset-0 rounded-full bg-[#A8D97C] shadow-[0_4px_0_#14210C66]">
            <span className="promo-pawn absolute inset-0 grid place-items-center text-[#1F4A24]">
              <Pawn className="h-8 w-8" />
            </span>
            <span className="promo-queen absolute inset-0 grid place-items-center text-[#14210C]">
              <Queen className="h-9 w-9" />
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}

/** Boleto válido a pantalla completa: sin encabezado, sin desplazamiento y con una sola acción. */
export function FinalTicket({
  badge,
  tournament,
  player,
  category,
  date,
  code,
  qrUrl,
  doorPayment,
  covered,
  saving,
  error,
  onSave,
}: {
  badge: string;
  tournament: string;
  player: string;
  category: string;
  date: string;
  code: string;
  qrUrl: string | null;
  doorPayment: string | null;
  /** Recién comprado: el QR se descubre al terminar la coronación. */
  covered: boolean;
  saving: boolean;
  error: string;
  onSave: () => void;
}) {
  return (
    <main className="purchase final-ticket bg-[#F3F8EF] text-center text-white">
      <div className="final-info ticket-top flex min-w-0 flex-col items-center justify-center bg-[#1F4A24] px-7 pt-[max(env(safe-area-inset-top),32px)] pb-5">
        <p className="inline-flex items-center gap-1.5 rounded-full bg-[#81B64C] px-3.5 py-1.5 text-[13px] font-bold text-[#14210C]">
          <Check className="h-4 w-4" strokeWidth={3} />
          {badge}
        </p>
        <h1
          className={`${display} mt-3 line-clamp-3 max-w-md ${player.length > 32 ? "text-[21px]" : "text-[28px]"} leading-tight font-extrabold text-balance break-words`}
        >
          {player}
        </h1>
        <p className="mt-1.5 line-clamp-2 max-w-md text-[15px] leading-snug font-semibold text-[#DCE8D4]">{tournament}</p>
        <p className="mt-0.5 text-sm leading-snug text-[#C6DDB8]">
          {category} · {date}
        </p>
      </div>

      <div className="final-qr ticket-bottom relative flex min-h-0 min-w-0 flex-col items-center bg-[#1F4A24] px-7 pt-6">
        <span aria-hidden="true" className="final-cut absolute inset-x-5 top-0 border-t-2 border-dashed border-[#4C8050]" />
        <div className="final-qr-area grid min-h-0 w-full flex-1 place-items-center">
          <div className="final-qr-box relative rounded-[28px] bg-white p-3">
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrUrl} alt="Código QR de tu boleto" className="h-full w-full" />
            ) : (
              <div className="h-full w-full rounded-[20px] bg-[#EAF2E4]" />
            )}
            {covered && (
              <span className="absolute inset-3">
                <BoardCover />
              </span>
            )}
          </div>
        </div>
        <p className="mt-3 font-mono text-lg font-bold tracking-widest">{code}</p>
        {doorPayment && (
          <p className="mt-2 mb-1 rounded-full bg-[#FEF3C7] px-4 py-1.5 text-sm font-bold text-[#92400E]">{doorPayment}</p>
        )}
      </div>

      <div className="final-action relative -mt-0.5 bg-[#1F4A24] px-5 pt-5 pb-[max(env(safe-area-inset-bottom),22px)]">
        <div className="mx-auto max-w-sm">
          {error && (
            <p role="alert" className="mb-2 text-[13px] font-semibold text-[#FEE2E2]">
              {error}
            </p>
          )}
          <PrimaryButton onClick={onSave} disabled={saving} busy={saving}>
            <Download className="h-5 w-5" />
            {saving ? "Preparando imagen…" : "Descargar boleto"}
          </PrimaryButton>
        </div>
      </div>
    </main>
  );
}
