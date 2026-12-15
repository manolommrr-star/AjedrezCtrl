import { createClient } from "@/core/supabase/client";
import { absoluteUrl } from "@/core/lib/routes";

export const supabase = createClient();

/**
 * Gets the current authenticated user from Supabase Auth.
 * Use this in client components.
 */
export async function getCurrentUser() {
  const { data: { user } } = await supabase.auth.getUser();
  return user;
}

/**
 * Gets the current session from Supabase Auth.
 * Use this in client components.
 */
export async function getSession() {
  const { data: { session } } = await supabase.auth.getSession();
  return session;
}

/**
 * Signs up a new user via Supabase Auth.
 * User creation is handled EXCLUSIVELY by Supabase Auth.
 * The database trigger (handle_new_user) only accepts buyer accounts or
 * emails invited in public.organizers.
 */
export async function signUp(email: string, password: string, metadata?: Record<string, unknown>) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: metadata,
      emailRedirectTo: absoluteUrl('/'),
    },
  });
  return { data, error };
}

/**
 * Signs in a user via Supabase Auth.
 */
export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  // Solo las cuentas en la tabla organizers entran al panel (los compradores no).
  if (!error && data.user && !(await isOrganizer())) {
    await supabase.auth.signOut({ scope: "local" });
    return {
      data: { user: null, session: null },
      error: {
        message:
          "Esta cuenta no tiene acceso al panel de organizador.",
      },
    };
  }
  return { data, error };
}

/**
 * Signs out the current user.
 */
export async function signOut() {
  const { error } = await supabase.auth.signOut();
  return { error };
}

/**
 * Resets password for a user.
 */
export async function resetPassword(email: string) {
  const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: absoluteUrl('/auth/reset-password/'),
  });
  return { data, error };
}

/**
 * Updates user password (requires active session).
 */
export async function updatePassword(newPassword: string) {
  const { data, error } = await supabase.auth.updateUser({ password: newPassword });
  return { data, error };
}

/**
 * Updates user metadata (requires active session).
 */
export async function updateUserMetadata(metadata: Record<string, unknown>) {
  const { data, error } = await supabase.auth.updateUser({ data: metadata });
  return { data, error };
}

/**
 * Gets user profile with auth info using the RPC function.
 */
export async function getUserProfile() {
  const { data, error } = await supabase.rpc("get_my_profile");
  return { data: data as import("@/core/types/supabase").UserWithAuth | null, error };
}

/**
 * Checks if a user is an active organizer.
 */
export async function checkOrganizerRole(userId?: string): Promise<boolean> {
  return isOrganizer(userId);
}

/** True if the (current) account is an active organizer (public.organizers). */
export async function isOrganizer(userId?: string): Promise<boolean> {
  const { data, error } = await supabase.rpc(
    "is_organizer",
    (userId ? { p_user_id: userId } : {}) as never
  );
  return !error && data === true;
}

/**
 * Listens for auth state changes.
 * Returns unsubscribe function.
 */
export function onAuthStateChange(callback: (event: string, session: import("@supabase/supabase-js").Session | null) => void) {
  return supabase.auth.onAuthStateChange(callback);
}