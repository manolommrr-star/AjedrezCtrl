import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Cliente con permisos de servidor: se salta las políticas, filtra siempre por usuario. */
export function adminClient(): SupabaseClient {
  const keys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  const key = keys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  return createClient(Deno.env.get("SUPABASE_URL")!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
