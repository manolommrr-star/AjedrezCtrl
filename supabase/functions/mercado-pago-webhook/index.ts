/** Avisos de pago de Mercado Pago. No lleva sesión: se valida la firma del aviso. */
import { adminClient } from "../_shared/db.ts";
import { handleWebhook, readConfig } from "../_shared/mercado-pago.ts";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  try {
    return await handleWebhook(adminClient(), readConfig((name) => Deno.env.get(name)), req);
  } catch (e) {
    console.error(e);
    return new Response("error", { status: 500 });
  }
});
