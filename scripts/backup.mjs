/**
 * Respaldo de la base en un archivo SQL restaurable.
 *
 *   npm run backup
 *
 * Guarda en `backups/` (fuera de git) y conserva los últimos 30. El archivo
 * tiene datos personales y contraseñas cifradas: no lo compartas ni lo subas.
 *
 * Solo lee: usa la CLI de Supabase con --read-only, así que hay que tener la
 * sesión iniciada (`npx supabase login`).
 *
 * Para restaurar en un proyecto con las migraciones ya aplicadas:
 *   npx supabase db query --remote=<ref> --file backups/<archivo>.sql
 * Agrega lo que falte; no borra ni sobrescribe filas existentes.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KEEP = 30;
// En orden de dependencias, para poder insertarlas tal cual.
export const TABLES = [
  ["auth", "users"],
  ["auth", "identities"],
  ["public", "organizers"],
  ["public", "buyers"],
  ["public", "tournaments"],
  ["public", "tournament_categories"],
  ["public", "registrations"],
  ["public", "payments"],
];

/** Una sola consulta, para que todas las tablas salgan del mismo instante. */
export function snapshotQuery() {
  const parts = TABLES.map(
    ([s, t]) => `'${s}.${t}', json_build_object(
      'columns', (select json_agg(column_name order by ordinal_position) from information_schema.columns
                  where table_schema = '${s}' and table_name = '${t}' and is_generated = 'NEVER'),
      'identity', (select coalesce(json_agg(column_name), '[]') from information_schema.columns
                  where table_schema = '${s}' and table_name = '${t}' and is_identity = 'YES'),
      'sequences', (select coalesce(json_agg(column_name), '[]') from information_schema.columns
                  where table_schema = '${s}' and table_name = '${t}'
                    and pg_get_serial_sequence('${s}.${t}', column_name) is not null),
      'rows', (select coalesce(json_agg(x), '[]') from ${s}.${t} x))`
  );
  return `select json_build_object(${parts.join(",\n")})::text as snapshot;`;
}

/** Convierte la lectura en SQL que se puede volver a ejecutar. */
export function toRestoreSql(snapshot, takenAt = new Date()) {
  const out = [
    `-- AjedrezCtrl: respaldo del ${takenAt.toISOString()}`,
    "-- Contiene datos personales. No compartir ni subir a internet.",
    "begin;",
    "-- Sin disparadores: las filas entran como estaban, sin recalcular cupos ni pagos.",
    "set local session_replication_role = replica;",
  ];
  for (const [s, t] of TABLES) {
    const { columns, identity, sequences, rows } = snapshot[`${s}.${t}`];
    out.push(`\n-- ${s}.${t}: ${rows.length} filas`);
    if (rows.length === 0) continue;
    const json = JSON.stringify(rows);
    let tag = "datos";
    while (json.includes(`$${tag}$`)) tag += "_";
    const cols = columns.map((c) => `"${c}"`).join(", ");
    out.push(
      `insert into ${s}.${t} (${cols})${identity.length ? " overriding system value" : ""}`,
      `select ${cols} from json_populate_recordset(null::${s}.${t}, $${tag}$${json}$${tag}$)`,
      "on conflict do nothing;"
    );
    for (const c of sequences) {
      out.push(`select setval(pg_get_serial_sequence('${s}.${t}', '${c}'), (select max("${c}") from ${s}.${t}));`);
    }
  }
  out.push("\ncommit;\n");
  return out.join("\n");
}

function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const env = readFileSync(path.join(root, ".env.production"), "utf8");
  const ref = env.match(/NEXT_PUBLIC_SUPABASE_URL="?https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];
  if (!ref) throw new Error("No encontré NEXT_PUBLIC_SUPABASE_URL en .env.production.");

  const tmp = mkdtempSync(path.join(tmpdir(), "ajedrezctrl-"));
  let stdout;
  try {
    const file = path.join(tmp, "snapshot.sql");
    writeFileSync(file, snapshotQuery());
    const res = spawnSync(
      `npx supabase db query --read-only --remote=${ref} --output-format json --file "${file}"`,
      { cwd: root, shell: true, encoding: "utf8", maxBuffer: 512 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] }
    );
    if (res.status !== 0) throw new Error(`Supabase no respondió:\n${res.stderr || res.stdout}`);
    stdout = res.stdout;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const parsed = JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1));
  const text = parsed.rows?.[0]?.snapshot;
  if (!text) throw new Error("La respuesta no trae datos; no se guardó ningún respaldo.");
  const snapshot = JSON.parse(text);

  const dir = path.join(root, "backups");
  mkdirSync(dir, { recursive: true });
  const now = new Date();
  const name = `respaldo-${now.toISOString().slice(0, 19).replace(/[:T]/g, "-")}.sql`;
  // Se escribe aparte y se renombra: nunca queda un respaldo a medias.
  writeFileSync(path.join(dir, `${name}.tmp`), toRestoreSql(snapshot, now));
  renameSync(path.join(dir, `${name}.tmp`), path.join(dir, name));

  const old = readdirSync(dir).filter((f) => /^respaldo-.*\.sql$/.test(f)).sort().slice(0, -KEEP);
  for (const f of old) rmSync(path.join(dir, f));

  console.log(`Respaldo guardado en backups/${name}`);
  for (const [s, t] of TABLES) console.log(`  ${s}.${t}: ${snapshot[`${s}.${t}`].rows.length}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
