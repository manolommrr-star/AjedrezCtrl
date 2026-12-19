import type { SupabaseClient } from "@supabase/supabase-js";
import { SIGNED_OUT, errorMessage } from "@/core/lib/errors";
import { createClient } from "@/core/supabase/client";
import type { CategoryInput, Registration, RegistrationInput, Tournament, TournamentInput } from "@/core/types/supabase";

/**
 * Lecturas y cambios de torneos y boletos. Todas devuelven `{ data, error }` con
 * `error` ya listo para mostrarse. Quién puede hacer qué lo decide la base.
 */
export interface Result<T> {
  data: T | null;
  error: string | null;
}

const ok = <T>(data: T): Result<T> => ({ data, error: null });
const fail = (error: string): Result<never> => ({ data: null, error });

const panel = () => createClient() as unknown as SupabaseClient;

const TOURNAMENT =
  "id, owner_id, slug, name, date, end_date, modality, venue, system, rounds, time_control, prize_mxn, rules, organizer, status, sale_paused, published_at, registration_close_at, online_payment, created_at, updated_at, categories:tournament_categories(*)";

/** Categorías en el orden en que se crearon; las quitadas solo se ven en torneos anteriores. */
function withCategories(t: Tournament, all = false): Tournament {
  const categories = (t.categories ?? []).filter((c) => all || c.is_active).sort((a, b) => a.id - b.id);
  return { ...t, categories };
}

/* ------------------------------- torneos --------------------------------- */

/** El torneo activo. `data: null` sin error significa que de verdad no tiene. */
export async function getActiveTournament(ownerId: string, db = panel()): Promise<Result<Tournament>> {
  const { data, error } = await db
    .from("tournaments")
    .select(TOURNAMENT)
    .eq("owner_id", ownerId)
    .in("status", ["Borrador", "Publicado"])
    .maybeSingle<Tournament>();
  if (error) return fail(errorMessage(error, "No pudimos abrir tu torneo."));
  return { data: data && withCategories(data), error: null };
}

/** Torneos finalizados o archivados, del más reciente al más antiguo. */
export async function getPastTournaments(ownerId: string, db = panel()): Promise<Result<Tournament[]>> {
  const { data, error } = await db
    .from("tournaments")
    .select(TOURNAMENT)
    .eq("owner_id", ownerId)
    .in("status", ["Finalizado", "Archivado"])
    .order("date", { ascending: false })
    .returns<Tournament[]>();
  if (error) return fail(errorMessage(error, "No pudimos traer tus torneos anteriores."));
  return ok(data.map((t) => withCategories(t, true)));
}

/** Página de compra: se recibe el cliente del comprador para no usar la sesión del panel. */
export async function getTournamentBySlug(slug: string, db: SupabaseClient): Promise<Result<Tournament>> {
  const { data, error } = await db
    .from("tournaments")
    .select(TOURNAMENT)
    .eq("slug", slug)
    .eq("status", "Publicado")
    .maybeSingle<Tournament>();
  if (error) return fail(errorMessage(error, "No pudimos abrir el torneo. Inténtalo otra vez."));
  return { data: data && withCategories(data), error: null };
}

/**
 * Crea (sin `current`) o guarda un torneo con sus categorías: se guarda todo o
 * nada. Con `current`, la base rechaza el cambio si otra pestaña guardó antes.
 */
export async function saveTournament(
  data: TournamentInput,
  categories: CategoryInput[],
  current?: Pick<Tournament, "id" | "updated_at">,
  db = panel()
): Promise<Result<Tournament>> {
  const { data: saved, error } = await db.rpc("save_tournament", {
    p_data: data,
    p_categories: categories,
    p_id: current?.id ?? null,
    p_updated_at: current?.updated_at ?? null,
  });
  if (error) return fail(errorMessage(error, "No se guardó el torneo. No cambió nada: inténtalo otra vez."));
  return ok(withCategories(saved as Tournament));
}

/** El enlace que tendrá el torneo con ese nombre (`null` si no se pudo consultar). */
export async function previewSlug(name: string, id?: number, db = panel()): Promise<string | null> {
  const { data } = await db.rpc("tournament_slug", { p_name: name, p_id: id ?? null });
  return (data as string | null) ?? null;
}

/** Cambia el estado, la pausa de la venta o el cobro en línea. */
export async function updateTournament(
  id: number,
  changes: Partial<Pick<Tournament, "status" | "sale_paused" | "online_payment">>,
  db = panel()
): Promise<Result<Tournament>> {
  const { data, error } = await db.from("tournaments").update(changes).eq("id", id).select(TOURNAMENT).maybeSingle<Tournament>();
  if (error) return fail(errorMessage(error, "No se guardó el cambio. Inténtalo otra vez."));
  if (!data) return fail("No encontramos ese torneo.");
  return ok(withCategories(data));
}

/* ------------------------------- boletos --------------------------------- */

/** Compra un boleto. Precio, pago, correo y código los pone la base. */
export async function createRegistration(
  input: RegistrationInput,
  db: SupabaseClient
): Promise<Result<Registration> & { alreadyHasTicket?: boolean }> {
  const { data: auth } = await db.auth.getSession();
  const user = auth.session?.user;
  if (!user?.email) return fail("Verifica tu correo para comprar el boleto.");

  const { data, error } = await db
    .from("registrations")
    .insert({ ...input, email: user.email, user_id: user.id })
    .select()
    .single<Registration>();
  if (error) {
    return {
      ...fail(errorMessage(error, "No se pudo completar la compra. Inténtalo otra vez.")),
      alreadyHasTicket: error.code === "23505" && error.message.includes("registrations_tournament_user_key"),
    };
  }
  return ok(data);
}

/** Boletos del comprador en un torneo. Un apartado que venció ya no cuenta. */
export async function getMyTickets(tournamentId: number, db: SupabaseClient): Promise<Result<Registration[]>> {
  const { data: auth } = await db.auth.getSession();
  if (!auth.session) return ok([]);
  const { data, error } = await db
    .from("registrations")
    .select("*")
    .eq("tournament_id", tournamentId)
    .eq("user_id", auth.session.user.id)
    .order("registered_at", { ascending: false })
    .returns<Registration[]>();
  if (error) return fail(errorMessage(error, "No pudimos buscar tu boleto. Inténtalo otra vez."));
  const now = Date.now();
  return ok(data.filter((r) => !(r.payment_status === "Pendiente" && r.hold_expires_at && Date.parse(r.hold_expires_at) < now)));
}

/** La API entrega como máximo 1,000 filas por consulta. */
const PAGE = 1000;

/** Todos los jugadores de un torneo, del más reciente al más antiguo. */
export async function getTournamentRegistrations(tournamentId: number, db = panel()): Promise<Result<Registration[]>> {
  const { data: auth } = await db.auth.getSession();
  if (!auth.session) return fail(SIGNED_OUT); // sin sesión la base respondería una lista vacía
  const all: Registration[] = [];
  for (;;) {
    // Por id y no por posición: una compra a media lectura no repite ni salta a nadie.
    let query = db
      .from("registrations")
      .select("*, category:tournament_categories(*)")
      .eq("tournament_id", tournamentId)
      .order("id", { ascending: false })
      .limit(PAGE);
    if (all.length) query = query.lt("id", all[all.length - 1].id);
    const { data, error } = await query.returns<Registration[]>();
    if (error) return fail(errorMessage(error, "No pudimos traer a los jugadores."));
    all.push(...data);
    if (data.length < PAGE) return ok(all);
  }
}

export async function updateRegistration(
  id: number,
  changes: Partial<Registration>,
  db = panel()
): Promise<Result<Registration>> {
  const { data, error } = await db
    .from("registrations")
    .update(changes)
    .eq("id", id)
    .select("*, category:tournament_categories(*)")
    .maybeSingle<Registration>();
  if (error) return fail(errorMessage(error, "No se guardó el cambio. Inténtalo otra vez."));
  if (!data) return fail("Ese boleto ya no existe. Actualiza la lista.");
  return ok(data);
}
