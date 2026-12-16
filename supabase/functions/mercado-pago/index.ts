/**
 * Acciones de Mercado Pago que pide la app (siempre con sesión iniciada):
 *   start  → dirección para autorizar la cuenta del organizador
 *   finish → termina la conexión con el código que devolvió Mercado Pago
 *   pay    → página de pago de un boleto del comprador
 *   check  → confirma el pago al volver de Mercado Pago
 */
import { adminClient } from "../_shared/db.ts";
import {
  UserError,
  checkRegistration,
  createCheckout,
  finishConnection,
  readConfig,
  startConnection,
} from "../_shared/mercado-pago.ts";

const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "content-type": "application/json",
};
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  try {
    const db = adminClient();
    const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const { data: auth } = await db.auth.getUser(jwt);
    if (!auth.user) return json({ error: "Tu sesión venció. Entra otra vez." }, 401);

    const cfg = readConfig((name) => Deno.env.get(name));
    const body = await req.json().catch(() => ({}));
    switch (body.action) {
      case "start":
        return json(await startConnection(db, cfg, auth.user.id));
      case "finish":
        return json(await finishConnection(db, cfg, auth.user.id, body));
      case "pay":
        return json(await createCheckout(db, cfg, auth.user.id, body.registration_id));
      case "check":
        return json(await checkRegistration(db, cfg, auth.user.id, body.registration_id));
      default:
        return json({ error: "Acción no válida." }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "Mercado Pago no está disponible en este momento." }, 500);
  }
});
