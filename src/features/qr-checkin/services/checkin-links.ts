import { absoluteUrl, scannerPath } from "@/core/lib/routes";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { QRValidationResult, Registration, TournamentCategory } from "@/core/types/supabase";

/* ----------------------------------------------------------------------------
 * Organizador (cliente del panel): ver / cambiar / desactivar el enlace
 * -------------------------------------------------------------------------- */

export function checkinLinkUrl(token: string): string {
  return absoluteUrl(scannerPath(token));
}

export async function getCheckinLink(db: SupabaseClient, tournamentId: number) {
  const { data, error } = await db.rpc("get_checkin_link", { p_tournament_id: tournamentId });
  return { token: (data as string | null) ?? null, error };
}

export async function resetCheckinLink(db: SupabaseClient, tournamentId: number) {
  const { data, error } = await db.rpc("reset_checkin_link", { p_tournament_id: tournamentId });
  return { token: (data as string | null) ?? null, error };
}

export async function disableCheckinLink(db: SupabaseClient, tournamentId: number) {
  const { error } = await db.rpc("disable_checkin_link", { p_tournament_id: tournamentId });
  return { error };
}

function formatMxn(n: number | null | undefined): string {
  return "$" + Number(n ?? 0).toLocaleString("es-MX");
}

/* ----------------------------------------------------------------------------
 * Staff (cliente sin sesión): todo validado en la base con el token
 * -------------------------------------------------------------------------- */

export interface ScannerCounts {
  total: number;
  arrived: number;
}

export interface ScannerSession {
  tournament: { id: number; name: string; date: string; venue: string | null };
  counts: ScannerCounts;
  recent: { id: number; full_name: string; category: string | null; checked_in_at: string | null }[];
}

interface ScannerRegistration {
  id: number;
  full_name: string;
  category: string | null;
  payment_status: Registration["payment_status"];
  payment_amount: number | null;
  checked_in_at: string | null;
}

export interface ScannerCheckInResponse {
  status:
    | "valid"
    | "already_used"
    | "withdrawn"
    | "unpaid"
    | "expired"
    | "refunded"
    | "not_found"
    | "other_tournament"
    | "invalid_format"
    | "link_invalid";
  registration?: ScannerRegistration;
  counts?: ScannerCounts;
}

export async function getScannerSession(db: SupabaseClient, token: string) {
  const { data, error } = await db.rpc("scanner_session", { p_token: token });
  return { session: (data as ScannerSession | null) ?? null, error };
}

/** Converts the database answer into the shape the scanner UI already understands. */
export function scannerResultFromDb(raw: string, res: ScannerCheckInResponse | null): QRValidationResult {
  const timestamp = new Date().toISOString();
  const base = { scannedRaw: raw, timestamp };
  const reg = res?.registration;
  const registration = reg
    ? ({
        id: reg.id,
        full_name: reg.full_name,
        payment_status: reg.payment_status,
        payment_amount: reg.payment_amount,
        checked_in_at: reg.checked_in_at,
        attendance_status: res?.status === "valid" || res?.status === "already_used" ? "Presente" : "Pendiente",
      } as Registration)
    : undefined;
  const category = reg?.category ? ({ name: reg.category } as TournamentCategory) : undefined;

  switch (res?.status) {
    case "valid":
      return {
        ...base,
        status: "valid",
        title: "Válido",
        message:
          reg?.payment_status === "Pendiente"
            ? `Llegada registrada. Cobra ${formatMxn(reg.payment_amount)} en la entrada.`
            : "Llegada registrada.",
        registration,
        category,
      };
    case "unpaid":
      return { ...base, status: "unpaid", title: "No ha pagado", message: "Este boleto no está pagado. Que lo pague antes de entrar.", registration, category };
    case "expired":
      return { ...base, status: "expired", title: "Boleto vencido", message: "No se pagó a tiempo y el lugar se liberó.", registration, category };
    case "refunded":
      return { ...base, status: "refunded", title: "Boleto reembolsado", message: "Se devolvió el dinero: este boleto ya no es válido.", registration, category };
    case "already_used":
      return { ...base, status: "already_used", title: "YaUsado", message: "Este boleto ya había entrado.", registration, category };
    case "withdrawn":
      return { ...base, status: "error", title: "Jugador retirado", message: "Consulta al organizador.", registration, category };
    case "other_tournament":
      return { ...base, status: "not_found", title: "Otro torneo", message: "Este boleto es de otro torneo." };
    case "invalid_format":
      return { ...base, status: "invalid_format", title: "Código no válido", message: "Escanea el QR o escribe el código del boleto (10 letras y números)." };
    case "link_invalid":
      return { ...base, status: "error", title: "Enlace desactivado", message: "Pide al organizador un enlace nuevo." };
    case "not_found":
    default:
      return { ...base, status: "not_found", title: "Boleto no encontrado", message: `No hay boleto "${raw}" en este torneo.` };
  }
}

export async function scannerCheckIn(db: SupabaseClient, token: string, code: string) {
  const { data, error } = await db.rpc("scanner_check_in", { p_token: token, p_code: code });
  if (error) {
    return {
      result: {
        status: "error",
        title: "Sin conexión",
        message: "No se pudo validar. Revisa tu internet e inténtalo de nuevo.",
        scannedRaw: code,
        timestamp: new Date().toISOString(),
      } as QRValidationResult,
      counts: null,
    };
  }
  const res = data as ScannerCheckInResponse;
  return { result: scannerResultFromDb(code, res), counts: res.counts ?? null };
}

export async function scannerUndo(db: SupabaseClient, token: string, registrationId: number) {
  const { data, error } = await db.rpc("scanner_undo_check_in", { p_token: token, p_registration_id: registrationId });
  const res = data as { status: "undone" | "too_late" | "link_invalid"; counts?: ScannerCounts } | null;
  return { ok: !error && res?.status === "undone", counts: res?.counts ?? null, status: res?.status ?? null };
}
