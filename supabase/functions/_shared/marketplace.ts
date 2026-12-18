/**
 * Comisión de la plataforma por boleto pagado en línea. Se descuenta de lo que
 * recibe el organizador (después de la de Mercado Pago); el jugador paga el
 * precio publicado. En un reembolso se devuelve la parte proporcional.
 *
 * La aplicación de Mercado Pago debe tener el modelo Marketplace. El panel
 * muestra este mismo porcentaje: al cambiarlo hay que publicar las funciones
 * y el sitio. Con `enabled: false` nadie la paga; para eximir a un organizador
 * se marca `fee_exempt` en la tabla organizers.
 */
export const MARKETPLACE = { enabled: true, feePercent: 5 };

/** Porcentaje vigente; 0 si está apagada. */
export function platformFeePercent(settings = MARKETPLACE): number {
  return settings.enabled ? Math.max(0, settings.feePercent) : 0;
}

/** Campo de comisión del cobro, en pesos con centavos; vacío si no hay comisión. */
export function marketplaceFee(amount: number, settings = MARKETPLACE): { marketplace_fee?: number } {
  const fee = Math.round(amount * platformFeePercent(settings)) / 100;
  return fee > 0 ? { marketplace_fee: fee } : {};
}
