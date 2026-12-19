import { absoluteUrl } from "@/core/lib/routes";
import { createClient } from "@/core/supabase/client";
import type { Organizer } from "@/core/types/supabase";

/** Cuenta de organizador de la sesión actual. `data: null` sin error: no tiene acceso al panel. */
export async function getOrganizer() {
  const { data, error } = await createClient().rpc("get_my_profile");
  return { data: (data as Organizer | null) ?? null, error };
}

/** Entra al panel. Solo las cuentas activas en la tabla organizers (los compradores no). */
export async function signIn(email: string, password: string): Promise<{ error: { message: string; status?: number } | null }> {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error };
  const organizer = await getOrganizer();
  if (organizer.data) return { error: null };
  await supabase.auth.signOut({ scope: "local" });
  return { error: organizer.error ?? { message: "Esta cuenta no tiene acceso al panel de organizador." } };
}

export async function resetPassword(email: string) {
  return createClient().auth.resetPasswordForEmail(email, { redirectTo: absoluteUrl("/auth/reset-password/") });
}
