import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/core/supabase/client";
import type {
  Tournament,
  TournamentCategory,
  CreateTournamentInput,
  UpdateTournamentInput,
  CreateCategoryInput,
  Registration,
  CreateRegistrationInput,
  TournamentRound,
  TournamentGame,
} from "@/core/types/supabase";

type TournamentRow = {
  id: number;
  owner_id: string;
  slug: string;
  name: string;
  description: string | null;
  date: string;
  modality: 'Presencial' | 'Online' | 'Híbrido';
  venue: string | null;
  system: 'Suizo' | 'Arena' | 'Round Robin' | 'Eliminación';
  rounds: number;
  time_control: string;
  prize_mxn: number;
  rules: string | null;
  status: 'Borrador' | 'Publicado' | 'En curso' | 'Finalizado' | 'Cancelado';
  registration_open_at: string | null;
  registration_close_at: string | null;
  max_participants: number | null;
  require_approval: boolean;
  online_payment?: boolean;
  organizer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  prize_money?: number | null;
  fide_event_id?: string | null;
  created_at: string;
  updated_at: string;
  categories?: CategoryRow[];
};

type CategoryRow = {
  id: number;
  tournament_id: number;
  name: string;
  description: string | null;
  age_filter: 'Libre' | 'Sub-8' | 'Sub-10' | 'Sub-12' | 'Sub-14' | 'Sub-16' | 'Sub-18' | 'Sub-20' | 'Veterano' | 'Femenil' | 'Mixta' | 'Personalizado';
  min_age: number | null;
  max_age: number | null;
  price_mxn: number;
  spots_total: number;
  spots_taken: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

type RegistrationRow = {
  id: number;
  user_id: string;
  tournament_id: number;
  category_id: number;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  club: string | null;
  curp?: string | null;
  city?: string | null;
  payment_status: Registration['payment_status'];
  ticket_code: string;
  hold_expires_at?: string | null;
  payment_amount: number | null;
  payment_reference: string | null;
  paid_at: string | null;
  attendance_status: Registration['attendance_status'];
  checked_in_at: string | null;
  registered_at: string;
  updated_at: string;
};

type RoundRow = {
  id: number;
  tournament_id: number;
  number: number;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  updated_at: string;
};

type GameRow = {
  id: number;
  round_id: number;
  white_id: number | null;
  black_id: number | null;
  result: TournamentGame["result"];
  created_at: string;
  updated_at: string;
};

interface Database {
  public: {
    Tables: {
      tournaments: {
        Row: TournamentRow;
        Insert: Omit<TournamentRow, "id" | "created_at" | "updated_at" | "categories">;
        Update: Partial<
          Omit<TournamentRow, "id" | "created_at" | "updated_at" | "categories">
        >;
        Relationships: [];
      };
      tournament_categories: {
        Row: CategoryRow;
        Insert: Omit<
          CategoryRow,
          | "id"
          | "created_at"
          | "updated_at"
          | "spots_taken"
          | "is_active"
          | "description"
          | "min_age"
          | "max_age"
        > & {
          description?: string | null;
          min_age?: number | null;
          max_age?: number | null;
          spots_taken?: number;
          is_active?: boolean;
        };
        Update: Partial<
          Omit<CategoryRow, "id" | "created_at" | "updated_at"> & {
            spots_taken?: number;
            is_active?: boolean;
          }
        >;
        Relationships: [];
      };
      registrations: {
        Row: RegistrationRow;
        Insert: Partial<RegistrationRow> & {
          tournament_id: number;
          category_id: number;
          full_name: string;
          email: string;
          user_id: string;
        };
        Update: Partial<RegistrationRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_tournament_with_categories: {
        Args: {
          p_owner_id: string;
          p_name: string;
          p_description: string | null;
          p_date: string;
          p_modality: TournamentRow["modality"];
          p_venue: string | null;
          p_system: TournamentRow["system"];
          p_rounds: number;
          p_time_control: string;
          p_prize_mxn: number;
          p_rules: string | null;
          p_registration_open_at: string | null;
          p_registration_close_at: string | null;
          p_max_participants: number | null;
          p_require_approval: boolean;
          p_categories: CreateTournamentInput["categories"] | null;
        };
        Returns: { tournament_id: number; slug: string };
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}

export function transformTournament(t: TournamentRow): Tournament {
  return {
    ...t,
    // CamelCase aliases
    ownerId: t.owner_id,
    timeControl: t.time_control,
    prize: `$ ${t.prize_mxn.toLocaleString("es-MX")} MXN`,
    prizeMoney: t.prize_money ?? t.prize_mxn,
    fideEventId: t.fide_event_id ?? null,
    startDate: t.start_date ?? t.date ?? null,
    endDate: t.end_date ?? null,
    registrationOpenAt: t.registration_open_at,
    registrationCloseAt: t.registration_close_at,
    maxParticipants: t.max_participants,
    requireApproval: t.require_approval,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    // Map joined categories with camelCase aliases
    categories: (t.categories || []).map(transformCategory),
  };
}

function transformCategory(c: CategoryRow): TournamentCategory {
  return {
    ...c,
    // CamelCase aliases
    tournamentId: c.tournament_id,
    ageFilter: c.age_filter,
    minAge: c.min_age,
    maxAge: c.max_age,
    priceMxn: c.price_mxn,
    spotsTotal: c.spots_total,
    spotsTaken: c.spots_taken,
    isActive: c.is_active,
    createdAt: c.created_at,
    updatedAt: c.updated_at,
  };
}

export function transformRegistration(r: RegistrationRow): Registration {
  return {
    ...r,
    // CamelCase aliases
    tournamentId: r.tournament_id,
    categoryId: r.category_id,
    userId: r.user_id,
    fullName: r.full_name,
    dateOfBirth: r.date_of_birth,
    paymentStatus: r.payment_status,
    paymentReference: r.payment_reference,
    paymentAmount: r.payment_amount,
    paidAt: r.paid_at,
    attendanceStatus: r.attendance_status,
    checkedInAt: r.checked_in_at,
    registeredAt: r.registered_at,
    updatedAt: r.updated_at,
  };
}

export function transformGame(g: GameRow): TournamentGame {
  return {
    ...g,
    roundId: g.round_id,
    whiteId: g.white_id,
    blackId: g.black_id,
  };
}

export function transformRound(r: RoundRow, games: GameRow[] = []): TournamentRound {
  return {
    ...r,
    tournamentId: r.tournament_id,
    startTime: r.start_time,
    endTime: r.end_time,
    games: games.filter((g) => g.round_id === r.id).map(transformGame),
  };
}

export async function getUserActiveTournament(userId: string) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data, error } = await (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("owner_id", userId)
    .in("status", ["Borrador", "Publicado"])
    .order("created_at", { ascending: false })
    .limit(1)
    .single();

  if (error) {
    return { data: null, error };
  }

  // Obtener categorías del torneo activo
  const { data: categories } = await (supabase)
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", data.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  return { data: data ? transformTournament({ ...data, categories: categories || [] }) : null, error: null };
}

/** Torneos cerrados del organizador (Finalizado o Cancelado), del más reciente al más antiguo. */
export async function getPastTournaments(userId: string) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data, error } = await supabase
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("owner_id", userId)
    .in("status", ["Finalizado", "Cancelado"])
    .order("date", { ascending: false });
  if (error || !data) return { data: [] as Tournament[], error };

  const ids = data.map((t) => t.id);
  const { data: categories } = ids.length
    ? await supabase
        .from("tournament_categories")
        .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
        .in("tournament_id", ids)
        .order("created_at", { ascending: true })
    : { data: [] };
  return {
    data: data.map((t) =>
      transformTournament({ ...t, categories: (categories ?? []).filter((c) => c.tournament_id === t.id) })
    ),
    error: null,
  };
}

/**
 * Asegura que solo exista un torneo activo (Borrador o Publicado) por usuario.
 * Cualquier torneo previo se marca como 'Cancelado' antes de crear el nuevo.
 */
export async function archivePreviousTournaments(userId: string, exceptId?: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  let query = (supabase)
    .from("tournaments")
    .update({ status: "Cancelado" })
    .eq("owner_id", userId)
    .in("status", ["Borrador", "Publicado"]);

  if (exceptId) {
    query = query.neq("id", exceptId);
  }

  await query;
}

export async function getTournaments(status?: Tournament['status']) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  let query = (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .order("created_at", { ascending: false });

  if (status) {
    query = query.eq("status", status);
  }

  const { data, error } = await query;
  return { data: data?.map(transformTournament) as Tournament[] | null, error };
}

export async function getPublishedTournaments() {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data, error } = await (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("status", "Publicado")
    .order("date", { ascending: true });
  return { data: data?.map(transformTournament) as Tournament[] | null, error };
}

/**
 * Public purchase page: pass the buyer client (createBuyerClient) so the
 * organizer's dashboard session is never used. Only published tournaments.
 */
export async function getTournamentBySlug(slug: string, client?: SupabaseClient) {
  const supabase = (client ?? createClient()) as unknown as SupabaseClient<Database>;

  // Obtener el torneo con columnas específicas (evita error 406 de PostgREST)
  const { data: tournament, error } = await (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("slug", slug)
    .eq("status", "Publicado")
    .single();

  if (error) {
    return { data: null, error };
  }

  // Obtener las categorías por separado con columnas específicas
  const { data: categories } = await (supabase)
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", tournament.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  return { data: transformTournament({ ...tournament, categories: categories || [] }), error: null };
}

export async function getTournamentById(id: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data, error } = await (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("id", id)
    .single();
  return { data: data ? transformTournament(data) : null, error };
}

export async function createTournament(input: CreateTournamentInput) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  // Asegurar unicidad: archivar cualquier torneo previo activo del usuario
  await archivePreviousTournaments(user.id);

  // Llamar a la función RPC para creación atómica (torneo + categorías en una transacción con security definer)
  // La RPC genera el slug internamente y devuelve el tournament_id y slug real
  const { data: rpcData, error: rpcError } = await (supabase).rpc(
    "create_tournament_with_categories",
    {
      p_owner_id: user.id,
      p_name: input.name,
      p_description: input.description || null,
      p_date: input.date,
      p_modality: input.modality,
      p_venue: input.venue || null,
      p_system: input.system,
      p_rounds: input.rounds,
      p_time_control: input.time_control,
      p_prize_mxn: input.prize_mxn || 0,
      p_rules: input.rules || null,
      p_registration_open_at: input.registration_open_at || null,
      p_registration_close_at: input.registration_close_at || null,
      p_max_participants: input.max_participants || null,
      p_require_approval: input.require_approval ?? false,
      p_categories: input.categories || null,
    }
  );

  if (rpcError) {
    return { data: null, error: { message: rpcError.message } };
  }

  const tournamentId = rpcData?.tournament_id;
  if (!tournamentId) {
    return {
      data: null,
      error: { message: "La función RPC no devolvió un ID de torneo válido" },
    };
  }

  // Asegurar estado inicial en 'Borrador' para respetar el flujo lineal idle -> draft -> published
  const targetStatus = input.initialStatus ?? "Borrador";
  if (targetStatus === "Borrador") {
    await (supabase.from("tournaments"))
      .update({ status: "Borrador" })
      .eq("id", tournamentId)
      .eq("owner_id", user.id);
  }

  const extraFields = {
    organizer: input.organizer ?? null,
    start_date: input.start_date ?? input.date.slice(0, 10),
    end_date: input.end_date ?? null,
    prize_money: input.prize_money ?? input.prize_mxn ?? null,
    fide_event_id: input.fide_event_id ?? null,
  };
  if (Object.values(extraFields).some((v) => v !== null && v !== "")) {
    await supabase
      .from("tournaments")
      .update(extraFields)
      .eq("id", tournamentId)
      .eq("owner_id", user.id);
  }

  // Obtener el torneo creado por ID (columnas específicas para evitar error 406)
  const { data: tournamentData, error: fetchError } = await (supabase)
    .from("tournaments")
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .eq("id", tournamentId)
    .single();

  if (fetchError) {
    return { data: null, error: { message: fetchError.message } };
  }

  const tournament = tournamentData as TournamentRow;

  // Obtener las categorías del torneo por separado (columnas específicas)
  const { data: categories } = await (supabase)
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", tournament.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  return { data: transformTournament({ ...tournament, categories: categories || [] }), error: null };
}

export async function updateTournament(
  id: number,
  updates: Partial<UpdateTournamentInput> & { status?: Tournament['status'] }
) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  const { data, error } = await (supabase
    .from("tournaments"))
    .update(updates)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .single();

  if (error || !data) {
    return { data: null, error };
  }

  const { data: categories } = await (supabase)
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", data.id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  return {
    data: transformTournament({ ...data, categories: categories || [] }),
    error: null,
  };
}

export async function updateTournamentWithCategories(
  id: number,
  updates: UpdateTournamentInput,
  categories?: Array<{
    id?: number;
    name: string;
    description?: string;
    age_filter: string;
    min_age?: number;
    max_age?: number;
    price_mxn: number;
    spots_total: number;
  }>
) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  const { data: tournamentData, error: tournamentError } = await (supabase
    .from("tournaments"))
    .update(updates)
    .eq("id", id)
    .eq("owner_id", user.id)
    .select("id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at")
    .single();

  if (tournamentError || !tournamentData) {
    return { data: null, error: tournamentError || { message: "No se pudo actualizar el torneo" } };
  }

  if (categories) {
    const { data: existingCats } = await (supabase)
      .from("tournament_categories")
      .select("id")
      .eq("tournament_id", id)
      .eq("is_active", true);

    const incomingNumericIds = new Set(
      categories
        .map((c) => c.id)
        .filter((cid): cid is number => typeof cid === "number" && Number.isFinite(cid))
    );

    // Deactivate removed categories instead of hard delete to protect registrations
    const toDeactivate = (existingCats || [])
      .map((c: { id: number }) => c.id)
      .filter((cid: number) => !incomingNumericIds.has(cid));

    if (toDeactivate.length > 0) {
      await (supabase)
        .from("tournament_categories")
        .update({ is_active: false })
        .in("id", toDeactivate);
    }

    for (const cat of categories) {
      if (cat.id && incomingNumericIds.has(cat.id)) {
        await (supabase)
          .from("tournament_categories")
          .update({
            name: cat.name,
            description: cat.description || null,
            age_filter: cat.age_filter as CategoryRow["age_filter"],
            min_age: cat.min_age ?? null,
            max_age: cat.max_age ?? null,
            price_mxn: cat.price_mxn,
            spots_total: cat.spots_total,
            is_active: true,
          })
          .eq("id", cat.id)
          .eq("tournament_id", id);
      } else {
        await (supabase)
          .from("tournament_categories")
          .insert({
            tournament_id: id,
            name: cat.name,
            description: cat.description || null,
            age_filter: cat.age_filter as CategoryRow["age_filter"],
            min_age: cat.min_age ?? null,
            max_age: cat.max_age ?? null,
            price_mxn: cat.price_mxn,
            spots_total: cat.spots_total,
            spots_taken: 0,
            is_active: true,
          });
      }
    }
  }

  const { data: refreshedCats } = await (supabase)
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", id)
    .eq("is_active", true)
    .order("created_at", { ascending: true });

  return {
    data: transformTournament({ ...tournamentData, categories: refreshedCats || [] }),
    error: null,
  };
}

export async function deleteTournament(id: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: { message: "Usuario no autenticado" } };
  }

  const { error } = await supabase
    .from("tournaments")
    .delete()
    .eq("id", id)
    .eq("owner_id", user.id);

  return { error };
}

export async function getTournamentCategories(tournamentId: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data, error } = await supabase
    .from("tournament_categories")
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .eq("tournament_id", tournamentId)
    .eq("is_active", true)
    .order("created_at", { ascending: true });
  return { data: data?.map(transformCategory) as TournamentCategory[] | null, error };
}

export async function createCategory(input: CreateCategoryInput) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  // Verify user owns the tournament
  const { data: tournament } = await (supabase
    .from("tournaments"))
    .select("owner_id")
    .eq("id", input.tournament_id)
    .single();

  if (!tournament || tournament.owner_id !== user.id) {
    return { data: null, error: { message: "No autorizado" } };
  }

  const { data, error } = await (supabase
    .from("tournament_categories"))
    .insert({ ...input, description: input.description ?? null })
    .select("id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at")
    .single();

  return { data: data ? transformCategory(data) : null, error };
}

export async function updateCategory(id: number, updates: Partial<CreateCategoryInput>) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  const { data, error } = await (supabase
    .from("tournament_categories"))
    .update(updates)
    .eq("id", id)
    .select()
    .single();

  return { data: data ? transformCategory(data) : null, error };
}

export async function deleteCategory(id: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { error: { message: "Usuario no autenticado" } };
  }

  const { error } = await supabase
    .from("tournament_categories")
    .delete()
    .eq("id", id);

  return { error };
}

export async function createRegistration(
  input: CreateRegistrationInput,
  client?: SupabaseClient
) {
  const supabase = (client ?? createClient()) as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user || !user.email) {
    return { data: null, error: { message: "Verifica tu correo para comprar el boleto." } };
  }

  // Get category price
  const { data: category } = await supabase
    .from("tournament_categories")
    .select("price_mxn, spots_total, spots_taken")
    .eq("id", input.category_id)
    .single<{ price_mxn: number; spots_total: number; spots_taken: number }>();

  if (!category) {
    return { data: null, error: { message: "Categoría no encontrada" } };
  }

  if (category.spots_taken >= category.spots_total) {
    return { data: null, error: { message: "No hay cupos disponibles" } };
  }

  const { data, error } = await (supabase
    .from("registrations"))
    .insert({
      ...input,
      // The verified email is the buyer's identity; ignore any other value.
      email: user.email,
      user_id: user.id,
      // Pago, monto, llegada y código los pone la base (no se confía en el navegador).
    })
    .select()
    .single();

  if (error?.code === "23505") {
    // One ticket per account per tournament: the UI shows the existing one.
    if (error.message.includes("registrations_tournament_user_key")) {
      return {
        data: null,
        error: {
          code: "already_has_ticket",
          message: "Ya compraste un boleto para este torneo con este correo.",
        },
      };
    }
    return {
      data: null,
      error: { message: "Este jugador (CURP) ya tiene boleto en esta categoría." },
    };
  }

  return { data: data ? transformRegistration(data) : null, error };
}

/**
 * Tickets bought by the signed-in (email-verified) user for one tournament.
 */
export async function getMyTournamentRegistrations(
  tournamentId: number,
  client?: SupabaseClient
) {
  const supabase = (client ?? createClient()) as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: [] as Registration[], error: null };
  }

  const { data, error } = await supabase
    .from("registrations")
    .select("*")
    .eq("tournament_id", tournamentId)
    .eq("user_id", user.id)
    .order("registered_at", { ascending: false });

  // Un apartado de pago en línea que venció ya no es un boleto.
  const now = Date.now();
  const active = (data ?? []).filter((r) => {
    const row = r as RegistrationRow;
    return !(row.payment_status === "Pendiente" && row.hold_expires_at && Date.parse(row.hold_expires_at) < now);
  });
  return {
    data: active.map((r) => transformRegistration(r as RegistrationRow)) as Registration[],
    error,
  };
}

export async function getUserRegistrations(userId?: string) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  let query = supabase
    .from("registrations")
    .select(`
      id, tournament_id, category_id, user_id, full_name, email, phone,
      date_of_birth, club, payment_status, payment_reference,
      payment_amount, paid_at, attendance_status, checked_in_at,
      registered_at, updated_at, ticket_code, hold_expires_at, curp, city,
      category:tournament_categories(id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active),
      tournament:tournaments(id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status)
    `)
    .order("registered_at", { ascending: false });

  if (userId) {
    query = query.eq("user_id", userId);
  } else {
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      query = query.eq("user_id", user.id);
    }
  }

  const { data, error } = await query;
  return { data: data?.map(transformRegistration) as Registration[] | null, error };
}

export async function getTournamentRegistrations(tournamentId: number) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  // Verify user owns the tournament
  const { data: tournament } = await supabase
    .from("tournaments")
    .select("owner_id")
    .eq("id", tournamentId)
    .single<{ owner_id: string }>();

  if (!tournament || tournament.owner_id !== user.id) {
    return { data: null, error: { message: "No autorizado" } };
  }

  const { data, error } = await supabase
    .from("registrations")
    .select(`
      id, tournament_id, category_id, user_id, full_name, email, phone,
      date_of_birth, club, payment_status, payment_reference,
      payment_amount, paid_at, attendance_status, checked_in_at,
      registered_at, updated_at, ticket_code, hold_expires_at, curp, city,
      category:tournament_categories(id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active)
    `)
    .eq("tournament_id", tournamentId)
    .order("registered_at", { ascending: false });

  return { data: data?.map(transformRegistration) as Registration[] | null, error };
}

export async function updateRegistration(id: number, updates: Partial<Registration>) {
  const supabase = createClient() as unknown as SupabaseClient<Database>;
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { data: null, error: { message: "Usuario no autenticado" } };
  }

  const { data, error } = await (supabase
    .from("registrations"))
    .update(updates as unknown as Partial<RegistrationRow>)
    .eq("id", id)
    .select()
    .single();

  return { data: data ? transformRegistration(data) : null, error };
}

export function slugifyTournamentName(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}