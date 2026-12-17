import type { Registration } from "../../core/types/supabase";

export type PaymentState = "waiting" | "approved" | "refund_due" | "refunded" | "abandoned";

/** Un cobro de Mercado Pago, como lo entrega my_tournament_payments. */
export interface OnlinePayment {
  id: string;
  registration_id: number | null;
  player_name: string | null;
  amount: number;
  operation: string | null;
  state: PaymentState;
  created_at: string;
  updated_at: string;
  checked_at: string | null;
}

export const PAYMENT_STATES: Record<PaymentState, { label: string; help: string; tone: "ok" | "wait" | "alert" | "muted" }> = {
  approved: { label: "Cobrado", tone: "ok", help: "Mercado Pago confirmó el pago y el boleto está activo." },
  waiting: { label: "Esperando pago", tone: "wait", help: "El jugador abrió el pago y aún no lo termina. Su lugar sigue apartado." },
  refund_due: {
    label: "Devolución pendiente",
    tone: "alert",
    help: "El jugador pagó cuando su lugar ya no estaba apartado. El dinero se le debe devolver.",
  },
  refunded: { label: "Devuelto", tone: "muted", help: "El dinero regresó al jugador." },
  abandoned: { label: "Sin completar", tone: "muted", help: "El jugador no terminó el pago a tiempo. No se le cobró nada." },
};

/** Pesos, con centavos solo si los hay. */
export function formatPesos(n: number): string {
  return `$${n.toLocaleString("es-MX", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

type Ticket = Pick<Registration, "payment_status" | "payment_amount" | "payment_reference" | "attendance_status" | "hold_expires_at">;

/** Lo cobrado en línea y en la entrada, y lo que falta por cobrar en la entrada. */
export function summarizePayments(payments: Pick<OnlinePayment, "state" | "amount">[], tickets: Ticket[]) {
  const sum = (amounts: (number | null | undefined)[]) =>
    Math.round(amounts.reduce<number>((total, a) => total + Number(a ?? 0) * 100, 0)) / 100;
  return {
    online: sum(payments.filter((p) => p.state === "approved").map((p) => p.amount)),
    door: sum(
      tickets
        .filter((t) => t.payment_status === "Pagado" && !t.payment_reference?.startsWith("MP-"))
        .map((t) => t.payment_amount)
    ),
    doorPending: sum(
      tickets
        .filter((t) => t.payment_status === "Pendiente" && !t.hold_expires_at && t.attendance_status !== "Retirado")
        .map((t) => t.payment_amount)
    ),
  };
}
