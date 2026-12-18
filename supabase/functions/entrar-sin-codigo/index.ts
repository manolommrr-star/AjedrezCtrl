/**
 * SOLO PROYECTO DE PRUEBAS: entrega el código de acceso del comprador sin
 * mandarlo por correo. Con esto cualquiera entra con cualquier correo, así que
 * no debe existir en el proyecto real: `config.jsonc` no la instala ahí y, si
 * alguien lo hiciera, responde 404.
 */
import { adminClient } from "../_shared/db.ts";

const TEST_HOST = "cqzvioarychkrlvrdlud.supabase.co";
const enabled =
  Deno.env.get("ENTORNO") === "pruebas" && new URL(Deno.env.get("SUPABASE_URL") ?? "http://x").host === TEST_HOST;

const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "content-type": "application/json",
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });

Deno.serve(async (req) => {
  if (!enabled) return json({ error: "No encontrado." }, 404);
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const email = String(body?.email ?? "").trim().toLowerCase();
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Revisa el correo." }, 400);

    const db = adminClient();
    const organizer = await db.from("organizers").select("email").eq("email", email).maybeSingle();
    if (organizer.error) throw organizer.error;
    if (organizer.data) return json({ error: "Ese correo es de un organizador. Usa otro." }, 403);

    const link = await db.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: { data: { account_type: "buyer" } },
    });
    if (link.error) throw link.error;
    const { user, properties } = link.data;
    if (user.user_metadata?.account_type !== "buyer") return json({ error: "Ese correo no es de un comprador. Usa otro." }, 403);

    if (user.app_metadata?.sin_codigo !== true) {
      // Quien sí verificó su correo conserva sus boletos en privado.
      const tickets = await db.from("registrations").select("id", { count: "exact", head: true }).eq("user_id", user.id);
      if (tickets.error) throw tickets.error;
      if (tickets.count) return json({ error: "Ese correo ya tiene boletos. Pide el código o usa otro correo." }, 403);
      const { error } = await db.auth.admin.updateUserById(user.id, { app_metadata: { sin_codigo: true } });
      if (error) throw error;
    }
    return json({ code: properties.email_otp });
  } catch (e) {
    console.error(e);
    return json({ error: "No se pudo entrar sin código. Inténtalo otra vez." }, 500);
  }
});
