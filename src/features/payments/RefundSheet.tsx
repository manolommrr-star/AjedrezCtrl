"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { Undo2 } from "lucide-react";
import { useState } from "react";
import { createClient } from "@/core/supabase/client";
import { Btn, Notice, Sheet } from "@/features/dashboard/components/ui";
import { refundPayment } from "@/features/payments/mercado-pago";
import { formatPesos } from "@/features/payments/payment-summary";
import { display } from "@/shared/components/ui/brand";

export interface RefundTarget {
  player: string;
  amount: number;
  /** Cobro de Mercado Pago (por cobro o por boleto), o null si se pagó en la entrada. */
  online: { payment_id: string } | { registration_id: number } | null;
}

/**
 * Confirma y hace una devolución. En línea, el servidor regresa el dinero y marca
 * el boleto; lo pagado en la entrada lo entrega el organizador y aquí se anota.
 */
export function RefundSheet({
  target,
  onDoorRefund,
  onDone,
  onClose,
}: {
  target: RefundTarget;
  /** Anota la devolución de un pago en la entrada. Devuelve el error, o null. */
  onDoorRefund?: () => Promise<string | null>;
  onDone: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { player, amount, online } = target;

  const refund = async () => {
    setBusy(true);
    setError("");
    const failed = online
      ? (await refundPayment(createClient() as unknown as SupabaseClient, online)).error
      : await onDoorRefund?.();
    if (failed) {
      setError(failed);
      setBusy(false);
      return;
    }
    await onDone();
    onClose();
  };

  return (
    <Sheet
      open
      onClose={busy ? () => {} : onClose}
      title="¿Deshacer la jugada?"
      footer={
        <div className="space-y-3">
          {error && <Notice tone="alert">{error}</Notice>}
          <div className="flex gap-3">
            <Btn size="lg" className="flex-1" onClick={onClose} disabled={busy}>
              Cancelar
            </Btn>
            <Btn size="lg" variant="danger" className="flex-1" loading={busy} icon={<Undo2 className="h-5 w-5" />} onClick={() => void refund()}>
              {online ? "Devolver" : "Ya lo devolví"}
            </Btn>
          </div>
        </div>
      }
    >
      <p className={`${display} text-[34px] leading-none font-extrabold tabular-nums`}>{formatPesos(amount)}</p>
      <p className="mt-1 text-[15px] font-bold break-words">{player}</p>
      <p className="mt-3 text-[15px] leading-relaxed text-[#4A5A4D]">
        {online
          ? "Sale de tu saldo de Mercado Pago y vuelve al medio con que pagó."
          : "Pagó en la entrada: entrégale el dinero y aquí queda anotado."}{" "}
        Su boleto deja de valer y el lugar se libera.
        {online && " No se puede deshacer."}
      </p>
    </Sheet>
  );
}
