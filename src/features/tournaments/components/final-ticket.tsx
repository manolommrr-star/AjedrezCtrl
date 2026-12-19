import { Check, Download, UserRoundPlus } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { playCrowning, primeSound, stopSound } from "@/features/tournaments/lib/crowning-sound";
import { Pawn, Queen } from "@/shared/components/ui/chess-pieces";
import { BoardCover, PrimaryButton } from "./purchase-ui";
import { display } from "@/shared/components/ui/brand";

/** La escena termina con su animación (`promo-scene`, en purchase.css); esto es solo por si nunca corre. */
const PROMOTION_LIMIT_MS = 9000;

/** Pantalla breve al volver de Mercado Pago, mientras se confirma el pago. */
export function ReturnWait() {
  return (
    <div role="status" className="grid h-dvh place-items-center bg-[#1F4A24] px-6 text-center text-white">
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
 *
 * `ready`: espera en el primer cuadro a que la persona toque el botón, porque sin
 * ese toque el navegador no deja sonar nada.
 */
export function Promotion({
  stage,
  onStart,
  onDone,
  onSkip,
}: {
  stage: "checking" | "ready" | "playing";
  onStart: () => void;
  onDone: () => void;
  onSkip: () => void;
}) {
  const scene = useRef<HTMLDivElement>(null);
  const playing = stage === "playing";

  useEffect(() => {
    if (!playing) return;
    let cancelled = false;
    const timer = window.setTimeout(onDone, PROMOTION_LIMIT_MS);
    const animation = scene.current?.getAnimations()[0];
    void animation?.ready
      .then(() => {
        if (!cancelled) void playCrowning(animation);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [playing, onDone]);

  const start = () => {
    primeSound();
    onStart();
  };
  const skip = () => {
    stopSound();
    onSkip();
  };

  return (
    <>
      <div
        ref={scene}
        aria-hidden="true"
        onClick={playing ? skip : stage === "ready" ? start : undefined}
        onAnimationEnd={(e) => e.target === e.currentTarget && onDone()}
        className="promo fixed inset-0 z-40 cursor-pointer overflow-hidden bg-[#1F4A24]"
      >
        <div className="promo-camera absolute top-1/2 left-1/2">
          <span className="promo-board absolute" />
          <span className="absolute -top-9 -left-9 h-[72px] w-[72px] bg-[#81B64C]/25" />
          {/* Dibujado a 4× y reducido, para que el acercamiento no lo amplíe y se vea nítido. */}
          <div className="absolute [transform:scale(0.25)]">
            <Queen className="promo-ghost absolute -top-[72px] -left-[72px] h-36 w-36 text-[#A8D97C]" />
            <span className="promo-ring absolute -top-[104px] -left-[104px] h-[208px] w-[208px] rounded-full border-16 border-[#A8D97C]" />
            {Array.from({ length: 18 }, (_, i) => (
              <span
                key={i}
                style={{ "--a": `${i * 20}deg`, "--d": i % 2 ? "-288px" : "-208px" } as CSSProperties}
                className={`promo-spark absolute -top-5 -left-5 h-10 w-10 rounded-lg ${
                  ["bg-[#81B64C]", "bg-white", "bg-[#A8D97C]"][i % 3]
                }`}
              />
            ))}
            <span className="promo-hop absolute -top-[104px] -left-[104px] block h-[208px] w-[208px]">
              <span className="promo-body absolute inset-0 rounded-full bg-[#A8D97C] shadow-[0_16px_0_#14210C66]">
                <span className="promo-pawn absolute inset-0 grid place-items-center text-[#1F4A24]">
                  <Pawn className="h-32 w-32" />
                </span>
                <span className="promo-queen absolute inset-0 grid place-items-center text-[#14210C]">
                  <Queen className="h-36 w-36" />
                </span>
              </span>
            </span>
          </div>
        </div>
      </div>
      {stage === "ready" && (
        <div className="ready-prompt rise pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-end px-5 pt-7 pb-[max(env(safe-area-inset-bottom),28px)] text-center text-white">
          <p role="status" className={`${display} mb-4 text-[28px] leading-tight font-extrabold`}>
            ¡Pago confirmado!
          </p>
          <div className="pointer-events-auto w-full max-w-sm">
            <PrimaryButton onClick={start}>Ver mi boleto</PrimaryButton>
          </div>
        </div>
      )}
    </>
  );
}

/** Boleto válido, solo en la pantalla: sin encabezado, sin desplazamiento y con una sola acción. */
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
  onOtherEmail,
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
  /** Ya tenía boleto: cierra la sesión de este correo para comprar con otro. */
  onOtherEmail?: () => Promise<void>;
}) {
  const [leaving, setLeaving] = useState(false);
  return (
    <main className="final-ticket bg-[#F3F8EF] text-center text-white">
      <div className="final-info ticket-top flex min-w-0 flex-col items-center justify-center bg-[#1F4A24] px-6 pt-6 pb-5">
        <p className="final-badge inline-flex items-center gap-1.5 rounded-full bg-[#81B64C] px-3.5 py-1.5 text-[13px] font-bold text-[#14210C]">
          <Check className="h-4 w-4" strokeWidth={3} />
          {badge}
        </p>
        <h1
          data-long={player.length > 32 || undefined}
          className={`${display} final-name mt-3 line-clamp-3 max-w-md leading-tight font-extrabold text-balance break-words`}
        >
          {player}
        </h1>
        <p className="mt-1.5 line-clamp-2 max-w-md text-[15px] leading-snug font-semibold text-[#DCE8D4]">{tournament}</p>
        <p className="mt-0.5 text-sm leading-snug text-[#C6DDB8]">
          {category} · {date}
        </p>
      </div>

      <div className="final-qr ticket-bottom relative flex min-h-0 min-w-0 flex-col items-center bg-[#1F4A24] px-6 pt-5 pb-4">
        <span aria-hidden="true" className="final-cut absolute border-dashed border-[#4C8050]" />
        <div className="final-qr-area grid min-h-0 w-full flex-1 place-items-center">
          <div className="final-qr-box relative rounded-[28px] bg-white">
            {qrUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrUrl} alt="Código QR de tu boleto" />
            ) : (
              <div className="rounded-[20px] bg-[#EAF2E4]" />
            )}
            {covered && (
              <span>
                <BoardCover />
              </span>
            )}
          </div>
        </div>
        <p className="final-code mt-3 font-mono text-lg font-bold tracking-widest">{code}</p>
        {doorPayment && (
          <p className="final-door mt-2 rounded-full bg-[#FEF3C7] px-4 py-1.5 text-sm font-bold text-[#92400E]">{doorPayment}</p>
        )}
      </div>

      <div className="final-action pt-4">
        {error && (
          <p role="alert" className="mb-2 text-[13px] font-semibold text-[#B91C1C]">
            {error}
          </p>
        )}
        <PrimaryButton onClick={onSave} disabled={saving} busy={saving}>
          <Download className="h-5 w-5" />
          {saving ? "Preparando imagen…" : "Descargar boleto"}
        </PrimaryButton>
        {onOtherEmail && (
          <button
            type="button"
            disabled={leaving}
            onClick={() => {
              setLeaving(true);
              void onOtherEmail().finally(() => setLeaving(false));
            }}
            className={`${display} mt-1.5 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full text-[15px] font-bold text-[#2A6B2E] transition hover:bg-[#E1EDD8] active:scale-[0.98] disabled:opacity-60`}
          >
            <UserRoundPlus className="h-5 w-5" />
            Comprar otro con otro correo
          </button>
        )}
      </div>
    </main>
  );
}
