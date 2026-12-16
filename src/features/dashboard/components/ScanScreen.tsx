"use client";

import { AlertTriangle, Camera, CheckCircle2, Keyboard, RefreshCw, SwitchCamera, Undo2, XCircle } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { QRValidationResult } from "@/core/types/supabase";
import { useQRScanner } from "@/features/qr-checkin/hooks/UseQRScanner";
import { Btn, Progress } from "@/features/dashboard/components/ui";

function describe(result: QRValidationResult) {
  switch (result.status) {
    case "valid":
      return { title: "Puede pasar", tone: "ok" as const, Icon: CheckCircle2 };
    case "already_used":
      return { title: "Este boleto ya entró", tone: "warn" as const, Icon: AlertTriangle };
    case "unpaid":
      return { title: "No ha pagado", tone: "bad" as const, Icon: XCircle };
    case "expired":
      return { title: "Boleto vencido", tone: "bad" as const, Icon: XCircle };
    case "refunded":
      return { title: "Boleto reembolsado", tone: "bad" as const, Icon: XCircle };
    case "capacity_exhausted":
      return { title: "Sin cupo en la categoría", tone: "bad" as const, Icon: XCircle };
    case "not_found":
      return { title: "Boleto no encontrado", tone: "bad" as const, Icon: XCircle };
    case "invalid_format":
      return { title: "Código no válido", tone: "bad" as const, Icon: XCircle };
    default:
      return { title: result.title || "No se pudo validar", tone: "bad" as const, Icon: XCircle };
  }
}

const TONE = {
  ok: "bg-[#81B64C] text-[#14210C]",
  warn: "bg-[#F5C451] text-[#3D2B00]",
  bad: "bg-[#E5484D] text-white",
};

export function ScanScreen({
  arrived,
  total,
  onValidate,
  onUndo,
  hasTournament,
  onGoToTournament,
  top,
}: {
  arrived: number;
  total: number;
  onValidate: (raw: string) => Promise<QRValidationResult>;
  /** Deshacer una llegada recién marcada (por un escaneo equivocado). */
  onUndo?: (registrationId: number) => Promise<boolean>;
  hasTournament: boolean;
  onGoToTournament?: () => void;
  /** Contenido extra arriba (p. ej. compartir el escáner con el staff). */
  top?: ReactNode;
}) {
  const [manualOpen, setManualOpen] = useState(false);
  const [manualCode, setManualCode] = useState("");
  const [undoing, setUndoing] = useState(false);

  const {
    videoRef,
    canvasRef,
    permissionState,
    isCameraActive,
    isScanning,
    isValidating,
    error,
    lastResult,
    scanHistory,
    startCamera,
    toggleFacingMode,
    submitManualCode,
    resetResult,
  } = useQRScanner({ autoStart: hasTournament, onValidateCode: onValidate });

  useEffect(() => {
    if (!lastResult) return;
    navigator.vibrate?.(lastResult.status === "valid" ? 90 : [70, 60, 70]);
  }, [lastResult]);

  if (!hasTournament) {
    return (
      <div className="flex flex-col items-center px-2 pt-12 text-center text-white">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-white/10 text-[#81B64C]">
          <Camera className="h-8 w-8" />
        </span>
        <h2 className="mt-5 text-xl font-extrabold">Nada que escanear aún</h2>
        <p className="mt-2 max-w-xs text-[15px] text-[#B3D19F]">
          El día del torneo, aquí escaneas el QR de cada boleto para registrar la llegada.
        </p>
        {onGoToTournament && (
          <Btn variant="primary" size="lg" className="mt-6 w-full max-w-xs" onClick={onGoToTournament}>
            Ir a mi torneo
          </Btn>
        )}
      </div>
    );
  }

  const handleManual = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    await submitManualCode(manualCode);
    setManualCode("");
  };

  const result = lastResult ? describe(lastResult) : null;
  const cameraBlocked = permissionState === "denied" || permissionState === "unsupported";

  return (
    <div className="space-y-4 text-white">
      {top}
      {/* Contador */}
      <div className="rounded-2xl bg-white/5 px-4 py-3">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-semibold text-[#B3D19F]">Llegaron</span>
          <span className="font-bold">
            {arrived} <span className="text-[#93B585]">de {total}</span>
          </span>
        </div>
        <div className="mt-2">
          <Progress value={arrived} max={total} tone="light" />
        </div>
      </div>

      {/* Cámara */}
      <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-3xl bg-black">
        <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        {isCameraActive && !result && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="relative h-[62%] w-[62%]">
              {["top-0 left-0 border-t-4 border-l-4 rounded-tl-2xl", "top-0 right-0 border-t-4 border-r-4 rounded-tr-2xl", "bottom-0 left-0 border-b-4 border-l-4 rounded-bl-2xl", "bottom-0 right-0 border-b-4 border-r-4 rounded-br-2xl"].map((c) => (
                <span key={c} className={`absolute h-10 w-10 border-[#81B64C] ${c}`} />
              ))}
            </div>
          </div>
        )}

        {isCameraActive && (
          <>
            <span className="absolute top-3 left-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1.5 text-[13px] font-semibold">
              <span className={`h-2 w-2 rounded-full ${isScanning ? "animate-pulse bg-[#81B64C]" : "bg-[#93B585]"}`} />
              {isValidating ? "Validando…" : "Apunta al QR"}
            </span>
            <button
              type="button"
              onClick={() => void toggleFacingMode()}
              aria-label="Cambiar cámara"
              className="absolute top-3 right-3 grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-black/60 active:bg-black/80"
            >
              <SwitchCamera className="h-5 w-5" />
            </button>
          </>
        )}

        {!isCameraActive && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
            <Camera className="h-10 w-10 text-[#81B64C]" />
            <p className="max-w-[16rem] text-[15px] text-[#C6DDB8]">
              {cameraBlocked
                ? "No hay permiso para usar la cámara. Actívalo en la configuración del navegador o escribe el código abajo."
                : error || "Activa la cámara para escanear boletos."}
            </p>
            {!cameraBlocked && (
              <Btn variant="primary" icon={<Camera className="h-5 w-5" />} onClick={() => void startCamera()}>
                Activar cámara
              </Btn>
            )}
          </div>
        )}

        {/* Resultado sobre la cámara: grande y legible a un brazo de distancia */}
        {lastResult && result && (
          <div className={`absolute inset-x-0 bottom-0 p-4 ${TONE[result.tone]}`} role="status" aria-live="assertive">
            <div className="flex items-start gap-3">
              <result.Icon className="mt-0.5 h-8 w-8 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-xl leading-tight font-extrabold">{result.title}</p>
                {lastResult.registration ? (
                  <>
                    <p className="mt-1 truncate text-base font-bold">{lastResult.registration.full_name}</p>
                    <p className="text-sm font-medium opacity-80">
                      {lastResult.category?.name ?? "General"}
                      {lastResult.registration.payment_status === "Pendiente" &&
                        lastResult.status !== "valid" &&
                        " · ⚠ Pago pendiente"}
                    </p>
                    {lastResult.status === "valid" && lastResult.registration.payment_status === "Pendiente" && (
                      <p className="mt-1 inline-block rounded-full bg-black/15 px-2 py-0.5 text-sm font-bold">
                        ⚠ Cobra{" "}
                        {lastResult.registration.payment_amount
                          ? `$${Number(lastResult.registration.payment_amount).toLocaleString("es-MX")}`
                          : "el boleto"}{" "}
                        en la entrada
                      </p>
                    )}
                    {(lastResult.status === "unpaid" || lastResult.status === "expired" || lastResult.status === "refunded") && (
                      <p className="text-sm font-semibold">{lastResult.message}</p>
                    )}
                    {lastResult.status === "already_used" && lastResult.registration.checked_in_at && (
                      <p className="text-sm font-semibold">
                        Entró a las{" "}
                        {new Date(lastResult.registration.checked_in_at).toLocaleTimeString("es-MX", {
                          hour: "numeric",
                          minute: "2-digit",
                        })}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-sm font-medium opacity-90">{lastResult.message}</p>
                )}
              </div>
            </div>
            <div className="mt-3 flex gap-2">
              {onUndo && lastResult.status === "valid" && lastResult.registration && (
                <button
                  type="button"
                  disabled={undoing}
                  onClick={async () => {
                    const id = lastResult.registration?.id;
                    if (!id) return;
                    setUndoing(true);
                    try {
                      if (await onUndo(id)) resetResult();
                    } finally {
                      setUndoing(false);
                    }
                  }}
                  className="flex min-h-12 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-black/10 px-4 text-sm font-bold active:bg-black/20 disabled:opacity-60"
                >
                  <Undo2 className="h-4 w-4" />
                  Deshacer
                </button>
              )}
              <button
                type="button"
                onClick={resetResult}
                className="min-h-12 flex-1 cursor-pointer rounded-xl bg-black/15 text-base font-bold active:bg-black/25"
              >
                Siguiente boleto
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Ingreso manual */}
      <div className="mx-auto max-w-md">
        {manualOpen ? (
          <form onSubmit={(e) => void handleManual(e)} className="flex gap-2">
            <input
              autoFocus
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Ej. K7QFM-2XA9P"
              aria-label="Código del boleto"
              autoCapitalize="characters"
              className="h-12 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3.5 text-base text-white outline-none placeholder:text-[#93B585] focus:border-[#81B64C]"
            />
            <Btn type="submit" variant="primary" loading={isValidating} disabled={!manualCode.trim()}>
              Validar
            </Btn>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setManualOpen(true)}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 text-[15px] font-semibold text-[#DCE8D4] active:bg-white/5"
          >
            <Keyboard className="h-5 w-5" />
            ¿No lee el QR? Escribe el código
          </button>
        )}
      </div>

      {/* Historial */}
      {scanHistory.length > 0 && (
        <div className="mx-auto max-w-md">
          <p className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-bold tracking-wide text-[#93B585] uppercase">
            <RefreshCw className="h-3.5 w-3.5" />
            Últimos escaneos
          </p>
          <ul className="divide-y divide-white/10 rounded-2xl bg-white/5">
            {scanHistory.slice(0, 5).map((item, i) => {
              const d = describe(item);
              return (
                <li key={`${item.timestamp}-${i}`} className="flex items-center gap-3 px-4 py-3">
                  <d.Icon
                    className={`h-5 w-5 shrink-0 ${
                      d.tone === "ok" ? "text-[#81B64C]" : d.tone === "warn" ? "text-[#F5C451]" : "text-[#E5484D]"
                    }`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">
                      {item.registration?.full_name ?? item.scannedRaw}
                    </span>
                    <span className="block text-[12px] text-[#93B585]">{d.title}</span>
                  </span>
                  <span className="shrink-0 text-[12px] text-[#93B585]">
                    {new Date(item.timestamp).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
