import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente para el escáner delegado (/escanear/<token>).
 * Sin sesión: no lee ni guarda la sesión del organizador ni la del comprador.
 * Todo el acceso pasa por funciones de la base que validan el token.
 */
let scannerClient: SupabaseClient | null = null;

export function createScannerClient(): SupabaseClient {
  if (!scannerClient) {
    scannerClient = createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        auth: {
          storageKey: "ajedrezctrl-scanner",
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );
  }
  return scannerClient;
}
