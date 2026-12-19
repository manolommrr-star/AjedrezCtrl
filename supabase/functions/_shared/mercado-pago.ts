/**
 * Mercado Pago para AjedrezCtrl (Checkout Pro).
 * Cada organizador autoriza su cuenta (OAuth) y los cobros entran directo a
 * ella, menos la comisión de la plataforma (ver marketplace.ts). Todo lo de aquí
 * corre en el servidor: los tokens nunca salen.
 *
 * Solo usa APIs web estándar (fetch, WebCrypto) para poder probarse en Node.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { marketplaceFee } from "./marketplace.ts";

const API = "https://api.mercadopago.com";
const DAY = 86_400_000;
/** El token dura 180 días; se renueva cuando le queda menos de un mes. */
const RENEW_BEFORE = 30 * DAY;

export interface Config {
  clientId: string;
  clientSecret: string;
  webhookSecret: string;
  /** Sitio público, sin diagonal final. */
  siteUrl: string;
  /** Base de las funciones, sin diagonal final. */
  functionsUrl: string;
  /** Ambiente de pruebas: solo participan cuentas de prueba de Mercado Pago. */
  testSite: boolean;
}

export function readConfig(env: (name: string) => string | undefined): Config {
  const need = (name: string) => {
    const value = env(name)?.trim();
    if (!value) throw new Error(`Falta el secreto ${name}`);
    return value;
  };
  return {
    clientId: need("MP_CLIENT_ID"),
    clientSecret: need("MP_CLIENT_SECRET"),
    webhookSecret: need("MP_WEBHOOK_SECRET"),
    siteUrl: (env("SITE_URL") || "https://manolommrr-star.github.io/AjedrezCtrl").replace(/\/+$/, ""),
    functionsUrl: `${need("SUPABASE_URL")}/functions/v1`,
    testSite: env("ENTORNO") === "pruebas",
  };
}

/** Error con un mensaje que sí se le puede mostrar a la persona. */
export class UserError extends Error {}

class MpError extends Error {
  constructor(readonly status: number, path: string, detail: string) {
    super(`Mercado Pago ${status} en ${path}: ${detail}`);
  }
}

async function mp<T>(path: string, init: { token?: string; method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? (init.body ? "POST" : "GET"),
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.idempotencyKey ? { "x-idempotency-key": init.idempotencyKey } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Solo el mensaje: nunca el cuerpo enviado, que puede llevar credenciales.
    throw new MpError(res.status, path.split("?")[0], String(data.message ?? data.error ?? ""));
  }
  return data as T;
}

function check<T>({ data, error }: { data: T; error: { message: string; code?: string } | null }): T {
  // P0001: mensajes escritos para la persona en las funciones de la base.
  if (error) throw error.code === "P0001" ? new UserError(error.message) : new Error(error.message);
  return data;
}

/* ------------------------------- cifrado -------------------------------- */

const b64 = {
  encode: (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)),
  decode: (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)),
  url: (bytes: Uint8Array) => b64.encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
};
const utf8 = new TextEncoder();

/** La llave sale del client secret: si se cambia, cada organizador vuelve a conectar su cuenta. */
async function tokenKey(cfg: Config): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", utf8.encode(cfg.clientSecret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: utf8.encode("ajedrezctrl-mp-tokens") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptToken(cfg: Config, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(cfg), utf8.encode(text));
  return `${b64.encode(iv)}.${b64.encode(new Uint8Array(data))}`;
}

export async function decryptToken(cfg: Config, text: string): Promise<string> {
  const [iv, data] = text.split(".").map(b64.decode);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await tokenKey(cfg), data));
}

/* --------------------------- conectar la cuenta -------------------------- */

const redirectUri = (cfg: Config) => `${cfg.siteUrl}/mercado-pago/`;

export async function startConnection(db: SupabaseClient, cfg: Config, userId: string): Promise<{ url: string }> {
  const organizer = check(
    await db.from("organizers").select("user_id").eq("user_id", userId).eq("is_active", true).maybeSingle()
  );
  if (!organizer) throw new UserError("Solo los organizadores pueden conectar una cuenta.");

  const random = () => b64.url(crypto.getRandomValues(new Uint8Array(32)));
  const state = random();
  const verifier = random();
  const challenge = b64.url(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(verifier))));

  check(await db.from("payment_oauth_states").delete().eq("owner_id", userId));
  check(await db.from("payment_oauth_states").insert({ state, owner_id: userId, code_verifier: verifier }));

  const url = new URL("https://auth.mercadopago.com.mx/authorization");
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    response_type: "code",
    platform_id: "mp",
    state,
    redirect_uri: redirectUri(cfg),
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return { url: url.toString() };
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  user_id: number;
}

async function tokenColumns(cfg: Config, t: TokenResponse) {
  return {
    access_token: await encryptToken(cfg, t.access_token),
    refresh_token: t.refresh_token ? await encryptToken(cfg, t.refresh_token) : null,
    expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    status: "active",
    updated_at: new Date().toISOString(),
  };
}

export async function finishConnection(
  db: SupabaseClient,
  cfg: Config,
  userId: string,
  input: { code?: unknown; state?: unknown }
): Promise<{ label: string }> {
  const expired = "La conexión venció. Inténtalo otra vez desde Ajustes.";
  if (typeof input.code !== "string" || typeof input.state !== "string") throw new UserError(expired);

  // Un solo uso, y solo para quien la empezó.
  const attempt = check(
    await db
      .from("payment_oauth_states")
      .delete()
      .eq("state", input.state)
      .eq("owner_id", userId)
      .gt("expires_at", new Date().toISOString())
      .select("code_verifier")
      .maybeSingle()
  );
  if (!attempt) throw new UserError(expired);

  let token: TokenResponse;
  try {
    token = await mp<TokenResponse>("/oauth/token", {
      body: {
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: "authorization_code",
        code: input.code,
        code_verifier: attempt.code_verifier,
        redirect_uri: redirectUri(cfg),
      },
    });
  } catch (e) {
    console.error(e);
    throw new UserError("Mercado Pago no aceptó la conexión. Inténtalo otra vez.");
  }

  const me = await mp<{ id: number; nickname?: string; email?: string; site_id?: string }>("/users/me", {
    token: token.access_token,
  });
  if (me.site_id !== "MLM") throw new UserError("Necesitas una cuenta de Mercado Pago de México.");

  const label = me.email || me.nickname || `Cuenta ${me.id}`;
  check(
    await db.from("payment_accounts").upsert({
      owner_id: userId,
      mp_user_id: me.id,
      label,
      connected_at: new Date().toISOString(),
      ...(await tokenColumns(cfg, token)),
    })
  );
  return { label };
}

/** Token vigente del organizador; lo renueva si está por vencer. */
async function sellerToken(db: SupabaseClient, cfg: Config, ownerId: string): Promise<string> {
  const read = async () =>
    check(
      await db
        .from("payment_accounts")
        .select("access_token, refresh_token, expires_at, updated_at")
        .eq("owner_id", ownerId)
        .maybeSingle()
    );
  const account = await read();
  if (!account) throw new Error(`El organizador ${ownerId} no tiene cuenta conectada`);

  let token: string;
  try {
    token = await decryptToken(cfg, account.access_token);
  } catch {
    await markReconnect(db, ownerId);
    throw new Error("No se pudo descifrar el token (¿cambió el client secret?)");
  }
  const left = Date.parse(account.expires_at) - Date.now();
  if (left > RENEW_BEFORE || !account.refresh_token) return token;

  try {
    const fresh = await mp<TokenResponse>("/oauth/token", {
      body: {
        client_id: cfg.clientId,
        client_secret: cfg.clientSecret,
        grant_type: "refresh_token",
        refresh_token: await decryptToken(cfg, account.refresh_token),
      },
    });
    check(await db.from("payment_accounts").update(await tokenColumns(cfg, fresh)).eq("owner_id", ownerId));
    return fresh.access_token;
  } catch (e) {
    // El refresh token es de un solo uso: quizá otra petición ya lo renovó.
    const now = await read();
    if (now && now.updated_at !== account.updated_at) return decryptToken(cfg, now.access_token);
    console.error("No se pudo renovar el token", e);
    if (left <= 0) {
      await markReconnect(db, ownerId);
      throw e;
    }
    return token;
  }
}

async function markReconnect(db: SupabaseClient, ownerId: string) {
  await db.from("payment_accounts").update({ status: "reconnect" }).eq("owner_id", ownerId);
}

/** Ejecuta con el token del organizador; si Mercado Pago ya no lo acepta, pide reconectar. */
async function asSeller<T>(db: SupabaseClient, cfg: Config, ownerId: string, run: (token: string) => Promise<T>): Promise<T> {
  const token = await sellerToken(db, cfg, ownerId);
  try {
    return await run(token);
  } catch (e) {
    if (e instanceof MpError && e.status === 401) await markReconnect(db, ownerId);
    throw e;
  }
}

/* -------------------------------- cobrar --------------------------------- */

interface Prepared {
  id: string;
  owner_id: string;
  amount: number;
  expires_at: string;
  init_point: string | null;
  tournament: string;
  slug: string;
  category: string;
  player: string;
  email: string;
}

/** Abre el cobro de un boleto y devuelve la página de pago. */
export async function createCheckout(
  db: SupabaseClient,
  cfg: Config,
  userId: string,
  registrationId: unknown
): Promise<{ url: string }> {
  if (!Number.isSafeInteger(registrationId)) throw new UserError("Boleto no válido.");
  const p = check(
    await db.rpc("payment_prepare", { p_registration_id: registrationId, p_user_id: userId })
  ) as Prepared;
  if (p.init_point) return { url: p.init_point };

  const organizer = check(
    await db.from("organizers").select("fee_exempt").eq("user_id", p.owner_id).maybeSingle()
  ) as { fee_exempt: boolean } | null;

  const back = `${cfg.siteUrl}/torneos/?t=${encodeURIComponent(p.slug)}&pago=1`;
  try {
    const pref = await asSeller(db, cfg, p.owner_id, (token) =>
      mp<{ id: string; init_point: string }>("/checkout/preferences", {
        token,
        body: {
          items: [
            {
              id: "boleto",
              title: `${p.tournament} · ${p.category}`.slice(0, 200),
              description: `Boleto de ${p.player}`.slice(0, 200),
              quantity: 1,
              currency_id: "MXN",
              unit_price: Number(p.amount),
            },
          ],
          ...(organizer?.fee_exempt ? {} : marketplaceFee(Number(p.amount))),
          // En pruebas el correo es de una persona real y el comprador de Mercado Pago no: no se mezclan.
          ...(cfg.testSite ? {} : { payer: { email: p.email } }),
          external_reference: p.id,
          notification_url: `${cfg.functionsUrl}/mercado-pago-webhook?pago=${p.id}&source_news=webhooks`,
          back_urls: { success: back, failure: back, pending: back },
          auto_return: "approved",
          expires: true,
          expiration_date_to: new Date(p.expires_at).toISOString(),
          // El lugar se aparta 30 minutos: solo medios que se acreditan al momento.
          binary_mode: true,
          payment_methods: {
            excluded_payment_types: [{ id: "ticket" }, { id: "atm" }, { id: "bank_transfer" }],
          },
        },
      })
    );
    check(
      await db.from("payments").update({ preference_id: pref.id, init_point: pref.init_point }).eq("id", p.id)
    );
    return { url: pref.init_point };
  } catch (e) {
    console.error(e);
    throw new UserError("No pudimos abrir Mercado Pago. Inténtalo en un momento.");
  }
}

interface MpPayment {
  id: number;
  status: string;
  transaction_amount: number;
  currency_id: string;
  collector_id: number;
  external_reference: string | null;
}

/**
 * Devuelve el pago completo. Repetirlo no devuelve dos veces: Mercado Pago no
 * regresa más de lo cobrado. La clave cambia cada 10 minutos para que un intento
 * rechazado (por ejemplo, sin saldo) no repita su respuesta vieja.
 */
const refundPayment = (token: string, mpPaymentId: number) =>
  mp(`/v1/payments/${mpPaymentId}/refunds`, {
    token,
    method: "POST",
    body: {},
    idempotencyKey: `devolver-${mpPaymentId}-${Math.floor(Date.now() / 600_000)}`,
  });

/** Aplica un pago al boleto y devuelve el dinero si ya no hay boleto que pagar. */
async function settle(db: SupabaseClient, token: string, paymentId: string, pay: MpPayment): Promise<string> {
  if (pay.external_reference !== paymentId) return "mismatch";
  const apply = async (status: string) =>
    check(
      await db.rpc("payment_apply", {
        p_id: paymentId,
        p_mp_payment_id: pay.id,
        p_status: status,
        p_amount: pay.transaction_amount,
        p_currency: pay.currency_id,
        p_collector: pay.collector_id,
      })
    ) as string;

  const result = await apply(pay.status);
  if (result === "mismatch") console.error(`El pago ${pay.id} no coincide con el cobro ${paymentId}`);
  if (result === "refund") {
    await refundPayment(token, pay.id);
    await apply("refunded");
  }
  return result;
}

/** Pregunta a Mercado Pago por los pagos de un cobro y los aplica. */
async function reviewCharge(db: SupabaseClient, cfg: Config, charge: { id: string; owner_id: string }): Promise<void> {
  await asSeller(db, cfg, charge.owner_id, async (token) => {
    const found = await mp<{ results: MpPayment[] }>(
      `/v1/payments/search?external_reference=${charge.id}&sort=date_created&criteria=desc`,
      { token }
    );
    for (const pay of found.results ?? []) await settle(db, token, charge.id, pay);
  });
}

/**
 * Revisión periódica por si se perdió un aviso o falló una devolución. La base
 * decide qué cobros tocan, así que llamarla de más no hace nada.
 */
export async function sweepPayments(db: SupabaseClient, cfg: Config): Promise<void> {
  const charges = check(await db.rpc("payments_to_review", {})) as { id: string; owner_id: string }[];
  for (const charge of charges ?? []) {
    try {
      await reviewCharge(db, cfg, charge);
    } catch (e) {
      console.error(`No se pudo revisar el cobro ${charge.id}`, e);
    }
  }
}

/** El organizador pide revisar un cobro de su torneo desde el panel. */
export async function reviewAsOrganizer(
  db: SupabaseClient,
  cfg: Config,
  userId: string,
  paymentId: unknown
): Promise<{ ok: true }> {
  if (typeof paymentId !== "string" || !UUID.test(paymentId)) throw new UserError("Pago no válido.");
  const charge = check(
    await db.from("payments").select("id, owner_id").eq("id", paymentId).eq("owner_id", userId).maybeSingle()
  );
  if (!charge) throw new UserError("Pago no válido.");
  try {
    await reviewCharge(db, cfg, charge);
  } catch (e) {
    console.error(e);
    throw new UserError("Mercado Pago no respondió o rechazó la devolución. Revisa tu saldo e inténtalo otra vez.");
  }
  check(await db.from("payments").update({ checked_at: new Date().toISOString() }).eq("id", paymentId));
  return { ok: true };
}

/**
 * El organizador devuelve el dinero de un cobro de su torneo. El boleto se marca
 * como reembolsado solo si Mercado Pago aceptó: si falla, todo queda igual.
 * Se puede pedir por cobro (Pagos) o por boleto (ficha del jugador).
 */
export async function refundAsOrganizer(
  db: SupabaseClient,
  cfg: Config,
  userId: string,
  input: { payment_id?: unknown; registration_id?: unknown }
): Promise<{ ok: true }> {
  const charges = db
    .from("payments")
    .select("id, owner_id, mp_payment_id, status")
    .eq("owner_id", userId)
    .in("status", ["approved", "refund_due", "refunded"])
    .not("mp_payment_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  if (typeof input.payment_id === "string" && UUID.test(input.payment_id)) charges.eq("id", input.payment_id);
  else if (Number.isSafeInteger(input.registration_id)) charges.eq("registration_id", input.registration_id);
  else throw new UserError("Pago no válido.");

  const charge = check(await charges.maybeSingle()) as {
    id: string;
    owner_id: string;
    mp_payment_id: number;
    status: string;
  } | null;
  if (!charge) throw new UserError("Este cobro no tiene dinero que devolver.");
  if (charge.status === "refunded") return { ok: true };

  try {
    const result = await asSeller(db, cfg, charge.owner_id, async (token) => {
      const read = () => mp<MpPayment>(`/v1/payments/${charge.mp_payment_id}`, { token });
      const pay = await read();
      if (pay.status === "approved") {
        await refundPayment(token, pay.id);
        return settle(db, token, charge.id, { ...pay, status: "refunded" });
      }
      return settle(db, token, charge.id, pay); // ya se había devuelto en Mercado Pago
    });
    // "none": el aviso de Mercado Pago llegó primero y ya lo dejó devuelto.
    const done =
      result === "refunded" ||
      check(await db.from("payments").select("status").eq("id", charge.id).maybeSingle())?.status === "refunded";
    if (!done) throw new UserError("Mercado Pago tiene este pago en revisión. Devuélvelo desde su página.");
  } catch (e) {
    if (e instanceof UserError) throw e;
    console.error(e);
    throw new UserError(
      e instanceof MpError && e.status < 500 && e.status !== 401
        ? "Mercado Pago rechazó la devolución. Revisa que tu cuenta tenga saldo suficiente. No se cambió nada."
        : "Mercado Pago no respondió. Revisa el cobro en unos minutos antes de intentarlo otra vez."
    );
  }
  return { ok: true };
}

/** Al volver de pagar: pregunta a Mercado Pago por si el aviso no ha llegado. */
export async function checkRegistration(
  db: SupabaseClient,
  cfg: Config,
  userId: string,
  registrationId: unknown
): Promise<{ status: string | null }> {
  if (!Number.isSafeInteger(registrationId)) throw new UserError("Boleto no válido.");
  const read = async () =>
    check(
      await db
        .from("registrations")
        .select("payment_status")
        .eq("id", registrationId)
        .eq("user_id", userId)
        .maybeSingle()
    )?.payment_status ?? null;

  const status = await read();
  if (status !== "Pendiente") return { status };

  const open = check(
    await db
      .from("payments")
      .select("id, owner_id")
      .eq("registration_id", registrationId)
      .eq("status", "open")
      .not("preference_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(3)
  );
  for (const p of open ?? []) await reviewCharge(db, cfg, p);
  return { status: await read() };
}

/* -------------------------------- avisos --------------------------------- */

/** Firma de los avisos: HMAC-SHA256 de "id:…;request-id:…;ts:…;". */
export async function validSignature(
  secret: string,
  header: string | null,
  requestId: string | null,
  dataId: string | null
): Promise<boolean> {
  const parts = new Map(
    (header ?? "").split(",").map((p) => {
      const i = p.indexOf("=");
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()] as const;
    })
  );
  const ts = parts.get("ts");
  const v1 = parts.get("v1");
  if (!ts || !v1 || !/^[0-9a-f]{64}$/i.test(v1)) return false;

  const manifest =
    (dataId ? `id:${dataId.toLowerCase()};` : "") + (requestId ? `request-id:${requestId};` : "") + `ts:${ts};`;
  const key = await crypto.subtle.importKey("raw", utf8.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const mac = Uint8Array.from(v1.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", key, mac, utf8.encode(manifest)); // compara en tiempo constante
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * Aviso de Mercado Pago. Del mensaje solo se toma el número de pago: el estado
 * y el monto se preguntan siempre a Mercado Pago. Un 5xx hace que reintente.
 */
export async function handleWebhook(db: SupabaseClient, cfg: Config, req: Request): Promise<Response> {
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({}));
  const dataId = url.searchParams.get("data.id");
  const signed = await validSignature(
    cfg.webhookSecret,
    req.headers.get("x-signature"),
    req.headers.get("x-request-id"),
    dataId
  );
  if (!signed) {
    console.error("Aviso con firma no válida");
    return new Response("firma no válida", { status: 401 });
  }

  if (body.type === "mp-connect" && String(body.action).includes("deauthorized") && body.user_id) {
    await db.from("payment_accounts").update({ status: "reconnect" }).eq("mp_user_id", body.user_id);
    return new Response("ok");
  }

  const paymentId = url.searchParams.get("pago");
  if (url.searchParams.get("type") !== "payment" || !paymentId || !UUID.test(paymentId) || !/^\d+$/.test(dataId ?? "")) {
    return new Response("ignorado");
  }
  const row = check(await db.from("payments").select("owner_id").eq("id", paymentId).maybeSingle());
  if (!row?.owner_id) return new Response("ignorado");

  try {
    const result = await asSeller(db, cfg, row.owner_id, async (token) =>
      settle(db, token, paymentId, await mp<MpPayment>(`/v1/payments/${dataId}`, { token }))
    );
    return new Response(result);
  } catch (e) {
    if (e instanceof MpError && e.status === 404) return new Response("no existe");
    console.error(e);
    return new Response("error", { status: 500 });
  }
}
