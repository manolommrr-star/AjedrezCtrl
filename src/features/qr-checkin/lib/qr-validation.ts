/**
 * Códigos de boleto.
 *
 * Cada boleto tiene un código secreto aleatorio de 10 caracteres que genera
 * la base (registrations.ticket_code). El QR lleva solo ese código, y los
 * escáneres solo aceptan ese código: no hay números consecutivos que se
 * puedan adivinar ni datos personales dentro del QR.
 *
 * La validación y el check-in ocurren en la base (checkin_by_code).
 */

const TICKET_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/;

/** Quita guiones/espacios y pasa a mayúsculas. Devuelve null si no es un código válido. */
export function normalizeTicketCode(raw: string | null | undefined): string | null {
  const code = (raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return TICKET_CODE_RE.test(code) ? code : null;
}

/** "K7QFM2XA9P" → "K7QFM-2XA9P" (más fácil de leer y dictar). */
export function formatTicketCode(code: string | null | undefined): string {
  const clean = (code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 10) return clean;
  return `${clean.slice(0, 5)}-${clean.slice(5)}`;
}

/** Contenido del QR de un boleto. */
export function ticketQrPayload(ticket: { ticket_code?: string | null }): string {
  return formatTicketCode(ticket.ticket_code);
}
