import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

function loadEnv() {
  const env = {};
  try {
    for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
      const match = line.match(/^([^#=]+)=(.*)$/);
      if (match) env[match[1].trim()] = match[2].trim();
    }
  } catch {
    Object.assign(env, process.env);
  }
  return env;
}

const env = loadEnv();
const url = env.NEXT_PUBLIC_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey =
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !anonKey) {
  console.error("Faltan NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY en .env.local");
  process.exit(1);
}

const supabase = createClient(url, anonKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

if (!process.env.DEMO_PASSWORD) {
  console.error("Define DEMO_PASSWORD con la contraseña de las cuentas demo.");
  process.exit(1);
}

const ORGANIZER = {
  email: "organizador.demo@ajedrezctrl.test",
  password: process.env.DEMO_PASSWORD,
  fullName: "Organizador Demo Swiss Manager",
};

const PLAYERS = [
  { full_name: "Valentina Ríos", club: "Club Central", category: "Libre", date_of_birth: "1998-04-12", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Andrés Cabrera", club: "Club Central", category: "Libre", date_of_birth: "1995-09-03", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Lucía Méndez", club: "Ajedrez Norte", category: "Libre", date_of_birth: "2001-01-27", payment_status: "Pagado", attendance_status: "Pendiente" },
  { full_name: "Diego Fuentes", club: "Ajedrez Norte", category: "Libre", date_of_birth: "1999-06-15", payment_status: "Pendiente", attendance_status: "Pendiente" },
  { full_name: "Sofía Navarro", club: "Club Sur", category: "Libre", date_of_birth: "2004-11-08", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Mateo Aguirre", club: "Club Sur", category: "Libre", date_of_birth: "2000-03-21", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Emiliano Castro", club: "Club Central", category: "Sub-18", date_of_birth: "2010-07-30", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Isabella Duarte", club: "Ajedrez Norte", category: "Sub-18", date_of_birth: "2011-02-14", payment_status: "Pagado", attendance_status: "Pendiente" },
  { full_name: "Santiago Peña", club: "Club Sur", category: "Sub-18", date_of_birth: "2012-10-05", payment_status: "Pendiente", attendance_status: "Pendiente" },
  { full_name: "Renata Luján", club: "Club Central", category: "Sub-18", date_of_birth: "2013-05-19", payment_status: "Pagado", attendance_status: "Presente" },
  { full_name: "Leonardo Ponce", club: "Ajedrez Norte", category: "Sub-18", date_of_birth: "2012-12-01", payment_status: "Pagado", attendance_status: "Pendiente" },
  { full_name: "Camila Serrano", club: "Club Sur", category: "Libre", date_of_birth: "1997-08-23", payment_status: "Exento", attendance_status: "Presente" },
];

async function ensureSessionUser(email, password) {
  const signIn = await supabase.auth.signInWithPassword({ email, password });
  if (signIn.data.user && signIn.data.session) return signIn.data.user;

  const signUp = await supabase.auth.signUp({ email, password });
  if (signUp.error) throw new Error(`signUp ${email}: ${signUp.error.message}`);

  const retry = await supabase.auth.signInWithPassword({ email, password });
  if (retry.error || !retry.data.session) {
    throw new Error(
      `No se pudo iniciar sesión como ${email}: ${retry.error?.message ?? "sin sesión"}. ` +
        "Si el proyecto exige confirmación de correo, desactívala en Supabase Auth para correr esta demo."
    );
  }
  return retry.data.user;
}

async function main() {
  const organizer = await ensureSessionUser(ORGANIZER.email, ORGANIZER.password);
  console.log(`Organizador listo: ${ORGANIZER.email} (${organizer.id})`);

  const startDate = new Date(Date.now() + 7 * 86_400_000);
  const endDate = new Date(Date.now() + 13 * 86_400_000);
  const isoDate = (d) => d.toISOString().slice(0, 10);
  const slug = `open-demo-swiss-manager-${Date.now().toString(36)}`;

  const { data: tournament, error: tournamentError } = await supabase
    .from("tournaments")
    .insert({
      owner_id: organizer.id,
      slug,
      name: "Open Demo Swiss Manager",
      description: "Torneo ficticio para probar la exportación a Swiss Manager.",
      date: startDate.toISOString(),
      modality: "Presencial",
      venue: "Club de Ajedrez Central, CDMX",
      system: "Suizo",
      rounds: 5,
      time_control: "90+30",
      prize_mxn: 25000,
      prize_money: 25000,
      organizer: "Club Ajedrez Local",
      start_date: isoDate(startDate),
      end_date: isoDate(endDate),
      fide_event_id: null,
      rules: "Ritmo 90+30, desempates Buchholz y Sonneborn-Berger.",
      status: "Publicado",
    })
    .select()
    .single();

  if (tournamentError) throw new Error(`Crear torneo: ${tournamentError.message}`);
  console.log(`Torneo creado: ${tournament.name} -> /torneos/${tournament.slug}`);

  const { data: categories, error: categoriesError } = await supabase
    .from("tournament_categories")
    .insert([
      { tournament_id: tournament.id, name: "Libre", description: "Categoría abierta.", age_filter: "Libre", price_mxn: 450, spots_total: 40 },
      { tournament_id: tournament.id, name: "Sub-18", description: "Hasta 18 años.", age_filter: "Sub-18", max_age: 18, price_mxn: 350, spots_total: 24 },
    ])
    .select();

  if (categoriesError) throw new Error(`Crear categorías: ${categoriesError.message}`);
  const categoryByName = Object.fromEntries(categories.map((c) => [c.name, c.id]));

  const registrationIds = [];
  for (const [index, player] of PLAYERS.entries()) {
    const email = `jugador.demo${index + 1}@ajedrezctrl.test`;
    const user = await ensureSessionUser(email, process.env.DEMO_PASSWORD);
    const { data: registration, error } = await supabase
      .from("registrations")
      .insert({
        tournament_id: tournament.id,
        category_id: categoryByName[player.category],
        user_id: user.id,
        full_name: player.full_name,
        email,
        phone: `55500010${String(index + 1).padStart(2, "0")}`,
        date_of_birth: player.date_of_birth,
        club: player.club,
        payment_status: player.payment_status,
        payment_amount: player.category === "Libre" ? 450 : 350,
        attendance_status: player.attendance_status,
      })
      .select()
      .single();

    if (error) throw new Error(`Inscribir ${player.full_name}: ${error.message}`);
    registrationIds.push(registration.id);
    console.log(`  Inscrito: ${player.full_name} (${player.category})`);
  }

  const organizerAgain = await ensureSessionUser(ORGANIZER.email, ORGANIZER.password);
  if (organizerAgain.id !== organizer.id) throw new Error("La sesión del organizador cambió.");

  const results = ["1-0", "0-1", "1/2-1/2", "1-0", "*"];
  for (let roundNumber = 1; roundNumber <= tournament.rounds; roundNumber++) {
    const { data: round, error: roundError } = await supabase
      .from("tournament_rounds")
      .insert({ tournament_id: tournament.id, number: roundNumber })
      .select()
      .single();
    if (roundError) throw new Error(`Crear ronda ${roundNumber}: ${roundError.message}`);

    const rotated = [...registrationIds.slice(roundNumber - 1), ...registrationIds.slice(0, roundNumber - 1)];
    const games = [];
    for (let i = 0; i + 1 < rotated.length; i += 2) {
      games.push({
        round_id: round.id,
        white_id: rotated[i],
        black_id: rotated[i + 1],
        result: results[(roundNumber + i) % results.length],
      });
    }
    const { error: gamesError } = await supabase.from("tournament_games").insert(games);
    if (gamesError) throw new Error(`Guardar partidas ronda ${roundNumber}: ${gamesError.message}`);
    console.log(`  Ronda ${roundNumber}: ${games.length} partidas`);
  }

  console.log("");
  console.log("Demo lista para probar la exportación:");
  console.log(`  Torneo:  /torneos/${tournament.slug}`);
  console.log(`  Login organizador: ${ORGANIZER.email} / ${ORGANIZER.password}`);
  console.log(`  Jugadores ficticios: ${PLAYERS.length} (jugador.demo1..12@ajedrezctrl.test)`);
  console.log("  Pulsa «Exportar a Swiss Manager (XML)» en la vista pública o el panel de inscripciones.");
}

main().catch((error) => {
  console.error(`Error en seed demo: ${error.message}`);
  process.exit(1);
});
