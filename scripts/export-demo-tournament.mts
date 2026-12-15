import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import {
  generateSwissManagerResultsXml,
  generateSwissManagerXml,
  validateForSwissManager,
} from "../src/features/tournaments/utils/export-torneo-xml";
import {
  transformRegistration,
  transformRound,
  transformTournament,
} from "../src/features/tournaments/services/tournaments-store";

function loadEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) env[match[1].trim()] = match[2].trim();
  }
  return env;
}

const env = loadEnv();
const supabase = createClient(
  env.NEXT_PUBLIC_SUPABASE_URL,
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } }
);

if (!process.env.DEMO_PASSWORD) {
  console.error("Define DEMO_PASSWORD con la contraseña de las cuentas demo.");
  process.exit(1);
}

const { error: signInError } = await supabase.auth.signInWithPassword({
  email: "organizador.demo@ajedrezctrl.test",
  password: process.env.DEMO_PASSWORD ?? "",
});
if (signInError) {
  console.error(`Login organizador demo: ${signInError.message}`);
  process.exit(1);
}

const { data: tournamentRow, error: tournamentError } = await supabase
  .from("tournaments")
  .select(
    "id, owner_id, slug, name, description, date, modality, venue, system, rounds, time_control, prize_mxn, rules, registration_open_at, registration_close_at, max_participants, require_approval, status, organizer, start_date, end_date, prize_money, fide_event_id, created_at, updated_at"
  )
  .ilike("slug", "open-demo-swiss-manager%")
  .order("id", { ascending: false })
  .limit(1)
  .single();
if (tournamentError) {
  console.error(`Torneo demo: ${tournamentError.message}`);
  process.exit(1);
}

const { data: categoryRows } = await supabase
  .from("tournament_categories")
  .select(
    "id, tournament_id, name, description, age_filter, min_age, max_age, price_mxn, spots_total, spots_taken, is_active, created_at, updated_at"
  )
  .eq("tournament_id", tournamentRow.id)
  .eq("is_active", true);

const tournament = transformTournament({
  ...(tournamentRow as unknown as Parameters<typeof transformTournament>[0]),
  categories: categoryRows ?? [],
});

const { data: registrationRows } = await supabase
  .from("registrations")
  .select(
    "id, tournament_id, category_id, user_id, full_name, email, phone, date_of_birth, club, payment_status, payment_reference, payment_amount, paid_at, attendance_status, checked_in_at, registered_at, updated_at"
  )
  .eq("tournament_id", tournament.id);
const registrations = (registrationRows ?? []).map((row) => transformRegistration(row as never));

const { data: roundRows } = await supabase
  .from("tournament_rounds")
  .select("id, tournament_id, number, start_time, end_time, created_at, updated_at")
  .eq("tournament_id", tournament.id)
  .order("number", { ascending: true });
const { data: gameRows } = roundRows?.length
  ? await supabase
      .from("tournament_games")
      .select("id, round_id, white_id, black_id, result, created_at, updated_at")
      .in(
        "round_id",
        roundRows.map((r) => r.id)
      )
  : { data: [] };
const rounds = (roundRows ?? []).map((row) => transformRound(row as never, (gameRows ?? []) as never));

const validation = validateForSwissManager(tournament, registrations, rounds.length);
console.log(`Torneo: ${tournament.name} (/torneos/${tournament.slug})`);
console.log(`Jugadores: ${registrations.length}, rondas: ${rounds.length}, partidas: ${rounds.reduce((n, r) => n + (r.games?.length ?? 0), 0)}`);
console.log(`Validación Swiss Manager: ${JSON.stringify(validation)}`);

if (!validation.ok) {
  console.error("La validación falló; no se generó el XML.");
  process.exit(1);
}

const xml = generateSwissManagerXml(tournament, registrations);
mkdirSync(new URL("../docs/examples", import.meta.url), { recursive: true });
const outPath = new URL("../docs/examples/swiss-manager-demo.xml", import.meta.url);
writeFileSync(outPath, xml, "utf8");
console.log(`XML guardado en docs/examples/swiss-manager-demo.xml`);
console.log(xml.split("\n").slice(0, 8).join("\n"));

const resultsXml = generateSwissManagerResultsXml(registrations, rounds);
writeFileSync(new URL("../docs/examples/swiss-manager-demo-results.xml", import.meta.url), resultsXml, "utf8");
console.log(`XML de resultados guardado en docs/examples/swiss-manager-demo-results.xml`);
