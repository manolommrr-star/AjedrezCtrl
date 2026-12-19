import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from "@supabase/supabase-js";
import { OFFLINE } from "@/core/lib/errors";
import type { Registration, Tournament } from "@/core/types/supabase";
import { platformFeePercent } from "../../../supabase/functions/_shared/marketplace";

/** Comisión de AjedrezCtrl por boleto pagado en línea (%), la misma que aplica el servidor. */
export const FEE_PERCENT = platformFeePercent();

/**
 * Llamadas a la función `mercado-pago` (servidor). El cliente se recibe como
 * parámetro para no mezclar la sesión del organizador con la del comprador.
 */
async function call<T>(client: SupabaseClient, body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  const { data, error } = await client.functions.invoke<T>("mercado-pago", { body });
  if (!error) return { data: data as T };
  if (error instanceof FunctionsHttpError) {
    const detail = (await (error.context as Response).json().catch(() => null)) as { error?: string } | null;
    if (detail?.error) return { error: detail.error };
  }
  if (error instanceof FunctionsFetchError) return { error: OFFLINE };
  return { error: "Mercado Pago no está disponible en este momento." };
}

export const startConnection = (client: SupabaseClient) => call<{ url: string }>(client, { action: "start" });

export const finishConnection = (client: SupabaseClient, code: string, state: string) =>
  call<{ label: string }>(client, { action: "finish", code, state });

export const payRegistration = (client: SupabaseClient, registrationId: number) =>
  call<{ url: string }>(client, { action: "pay", registration_id: registrationId });

export const checkPayment = (client: SupabaseClient, registrationId: number) =>
  call<{ status: Registration["payment_status"] | null }>(client, { action: "check", registration_id: registrationId });

/** El organizador pide revisar un cobro de su torneo. */
export const reviewPayment = (client: SupabaseClient, paymentId: string) =>
  call<{ ok: true }>(client, { action: "review", payment_id: paymentId });

/** El organizador devuelve el dinero de un cobro, por cobro o por boleto. */
export const refundPayment = (client: SupabaseClient, target: { payment_id: string } | { registration_id: number }) =>
  call<{ ok: true }>(client, { action: "refund", ...target });

/**
 * Boleto apartado en línea que todavía no está pagado: aún no sirve para entrar.
 * Sin apartado se paga en la entrada, aunque después se active el cobro en línea.
 */
export function needsOnlinePayment(
  r: Pick<Registration, "payment_status" | "attendance_status" | "hold_expires_at">,
  t: Pick<Tournament, "online_payment">
): boolean {
  return Boolean(t.online_payment) && Boolean(r.hold_expires_at) && r.payment_status === "Pendiente" && r.attendance_status !== "Retirado";
}

/** El pago lo registró Mercado Pago (no el organizador a mano). */
export function paidWithMercadoPago(r: Pick<Registration, "payment_reference">): boolean {
  return Boolean(r.payment_reference?.startsWith("MP-"));
}
