import { FunctionsHttpError, createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { IS_TEST_SITE } from "@/core/lib/routes";

/**
 * Supabase client used ONLY by the public ticket-purchase pages (/torneos/*).
 *
 * It keeps its session under its own storage key, so:
 * - an organizer signed in to the dashboard is never seen here (the buyer
 *   must verify their email on this page, every time, independently);
 * - a buyer verified here is never signed in to the dashboard;
 * - "Cambiar correo" here never signs the organizer out.
 *
 * Do not import "@/core/supabase/client" or "@/core/supabase/session" from
 * purchase-page code: that would create the dashboard client on this page.
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// El sitio de pruebas comparte dominio con el real: cada uno guarda su propia sesión.
export const BUYER_STORAGE_KEY = IS_TEST_SITE ? "ajedrezctrl-buyer-auth-pruebas" : "ajedrezctrl-buyer-auth";
export const BUYER_ACCOUNT_TYPE = "buyer";

let buyerClient: SupabaseClient | null = null;

export function createBuyerClient(): SupabaseClient {
  if (!buyerClient) {
    buyerClient = createSupabaseClient(supabaseUrl!, supabaseKey!, {
      auth: {
        storageKey: BUYER_STORAGE_KEY,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: "implicit",
      },
    });
  }
  return buyerClient;
}

/**
 * Passwordless access: sends a one-time code (and magic link) to the email.
 * The email IS the buyer's account; it is created on first use and marked
 * as a buyer account so it can never operate the organizer dashboard.
 * The Supabase "Magic Link" email template must include {{ .Token }}.
 */
export async function sendBuyerEmailCode(email: string, redirectTo?: string) {
  return createBuyerClient().auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      shouldCreateUser: true,
      emailRedirectTo: redirectTo,
      data: { account_type: BUYER_ACCOUNT_TYPE },
    },
  });
}

export async function verifyBuyerEmailCode(email: string, token: string) {
  return createBuyerClient().auth.verifyOtp({
    email: email.trim().toLowerCase(),
    token: token.trim(),
    type: "email",
  });
}

/**
 * Solo en el sitio de pruebas: entra sin esperar el correo. La función existe
 * únicamente en ese proyecto de Supabase. Devuelve el mensaje de error, o null.
 */
export async function enterWithoutCode(email: string): Promise<string | null> {
  const failed = "No se pudo entrar sin código. Inténtalo otra vez.";
  const { data, error } = await createBuyerClient().functions.invoke("entrar-sin-codigo", { body: { email } });
  if (error) {
    const detail = error instanceof FunctionsHttpError ? await error.context.json().catch(() => null) : null;
    return detail?.error ?? failed;
  }
  const { error: otpError } = await verifyBuyerEmailCode(email, data.code);
  return otpError ? failed : null;
}

export async function signOutBuyer() {
  // "local": only this browser's buyer session; never other devices/sessions.
  return createBuyerClient().auth.signOut({ scope: "local" });
}
