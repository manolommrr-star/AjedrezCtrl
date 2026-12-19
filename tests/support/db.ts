/**
 * Postgres real en memoria (PGlite) con todas las migraciones del proyecto.
 * Sirve para probar reglas, permisos y funciones sin tocar ninguna base.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

/** Lo mínimo de Supabase que las migraciones dan por hecho. */
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls; create role supabase_auth_admin;
  create schema extensions; create schema auth;
  grant usage on schema public, extensions, auth to anon, authenticated, service_role;
  create table auth.users (
    id uuid primary key default gen_random_uuid(), email text unique,
    email_confirmed_at timestamptz, raw_user_meta_data jsonb default '{}');
  create function auth.jwt() returns jsonb language sql stable as
    $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select auth.jwt() ->> 'role' $$;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  create publication supabase_realtime;
`;

const MIGRATIONS = 'supabase/migrations';

/** Quién hace la consulta: una cuenta, alguien sin sesión o el servidor. */
export type Who = { id: string; verified?: boolean } | 'anon' | 'service_role';

/** `until`: se detiene antes de esa migración; `migrateRest` aplica las demás. */
export async function openDb(options: { until?: string } = {}) {
  const pg = await PGlite.create({ extensions: { pgcrypto } });
  await pg.exec(SUPABASE);
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const migrate = async (names: string[]) => {
    for (const name of names) {
      try {
        await pg.exec(readFileSync(`${MIGRATIONS}/${name}`, 'utf8'));
      } catch (e) {
        throw new Error(`${name}: ${(e as Error).message}`);
      }
    }
  };
  const until = options.until;
  const cut = until ? files.findIndex((f) => f.startsWith(until)) : files.length;
  if (cut < 0) throw new Error(`No existe la migración ${until}`);
  await migrate(files.slice(0, cut));

  const sql = async <T = Record<string, unknown>>(query: string, params: unknown[] = []) =>
    (await pg.query<T>(query, params)).rows;

  /** Consulta con los permisos y la sesión de esa persona, como lo hace la API. */
  const as = <T = Record<string, unknown>>(who: Who, query: string, params: unknown[] = []): Promise<T[]> => {
    const role = typeof who === 'string' ? who : 'authenticated';
    const claims =
      typeof who === 'string'
        ? { role }
        : { role, sub: who.id, amr: [{ method: who.verified === false ? 'password' : 'otp' }] };
    return pg.transaction(async (tx) => {
      await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<T>(query, params)).rows;
    });
  };

  return {
    sql,
    as,
    migrateRest: () => migrate(files.slice(cut)),
    close: () => pg.close(),
    async organizer(email: string) {
      await sql('select public.invite_organizer($1, $2)', [email, 'Club']);
      const [{ id }] = await sql<{ id: string }>('insert into auth.users (email) values ($1) returning id', [email]);
      await sql('select public.invite_organizer($1)', [email]);
      return { id };
    },
    async buyer(email: string) {
      const [{ id }] = await sql<{ id: string }>(
        `insert into auth.users (email, raw_user_meta_data) values ($1, '{"account_type":"buyer"}') returning id`,
        [email]
      );
      return { id };
    },
  };
}
export type TestDb = Awaited<ReturnType<typeof openDb>>;
