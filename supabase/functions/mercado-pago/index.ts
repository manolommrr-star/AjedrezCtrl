/**
 * Acciones de Mercado Pago que pide la app (con sesión iniciada, salvo sweep):
 *   start  → dirección para autorizar la cuenta del organizador
 *   finish → termina la conexión con el código que devolvió Mercado Pago
 *   pay    → página de pago de un boleto del comprador
 *   check  → confirma el pago al volver de Mercado Pago
 *   review → el organizador revisa un cobro de su torneo
 *   refund → el organizador devuelve el dinero de un cobro
 *   sweep  → tarea programada: revisa los cobros que se quedaron sin aviso
 */
import { adminClient } from "../_shared/db.ts";
import {
  UserError,
  checkRegistration,
  createCheckout,
  finishConnection,
  readConfig,
  refundAsOrganizer,
  reviewAsOrganizer,
  startConnection,
  sweepPayments,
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
    const body = await req.json().catch(() => ({}));
    if (body?.action === "sweep") {
      await sweepPayments(db, readConfig((name) => Deno.env.get(name)));
      return json({ ok: true });
    }
    const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    const { data: auth } = await db.auth.getUser(jwt);
    if (!auth.user) return json({ error: "Tu sesión venció. Entra otra vez." }, 401);

    const cfg = readConfig((name) => Deno.env.get(name));
    switch (body?.action) {
      case "start":
        return json(await startConnection(db, cfg, auth.user.id));
      case "finish":
        return json(await finishConnection(db, cfg, auth.user.id, body));
      case "pay":
        return json(await createCheckout(db, cfg, auth.user.id, body.registration_id));
      case "check":
        return json(await checkRegistration(db, cfg, auth.user.id, body.registration_id));
      case "review":
        return json(await reviewAsOrganizer(db, cfg, auth.user.id, body.payment_id));
      case "refund":
        return json(await refundAsOrganizer(db, cfg, auth.user.id, body));
      default:
        return json({ error: "Acción no válida." }, 400);
    }
  } catch (e) {
    if (e instanceof UserError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: "Mercado Pago no está disponible en este momento." }, 500);
  }
});
