/**
 * Cliente real de Supabase contra la base en memoria: traduce a SQL las pocas
 * peticiones que hace el proyecto, con los permisos de quien pregunta. Así se
 * prueba el código tal cual, columnas y mensajes de error incluidos.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { TestDb, Who } from './db';

/** Igual que en Supabase: una consulta nunca entrega más filas que estas. */
const MAX_ROWS = 1000;

/** Relaciones que se piden junto con cada tabla. */
const EMBEDS: Record<string, string> = {
  tournaments:
    "(select coalesce(jsonb_agg(c), '[]') from public.tournament_categories c where c.tournament_id = q.id) as categories",
  registrations: '(select to_jsonb(c) from public.tournament_categories c where c.id = q.category_id) as category',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function where(params: URLSearchParams, values: unknown[]): string {
  const rules: string[] = [];
  for (const [column, raw] of params) {
    if (['select', 'order', 'limit', 'columns'].includes(column)) continue;
    const [, op, value] = /^(eq|lt|in|not\.is)\.(.*)$/.exec(raw) ?? [];
    if (op === 'eq' || op === 'lt') rules.push(`${column} ${op === 'eq' ? '=' : '<'} $${values.push(value)}`);
    else if (op === 'in') {
      const list = value.slice(1, -1).split(',').map((v) => `$${values.push(v.replace(/^"|"$/g, ''))}`);
      rules.push(`${column} in (${list.join(', ')})`);
    } else if (op === 'not.is' && value === 'null') rules.push(`${column} is not null`);
    else throw new Error(`Filtro sin traducir: ${column}=${raw}`);
  }
  return rules.length ? `where ${rules.join(' and ')}` : '';
}

async function handle(db: TestDb, who: Who, input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const path = url.pathname.replace('/rest/v1/', '');
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const params = url.searchParams;
  const values: unknown[] = [];

  let query: string;
  if (path.startsWith('rpc/')) {
    const args = Object.entries(body).map(
      ([name, v]) => `${name} => $${values.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v)}`
    );
    query = `select to_jsonb(public.${path.slice(4)}(${args.join(', ')})) as j`;
  } else {
    const table = `public.${path}`;
    const select = params.get('select') ?? '*';
    const embed = select.includes('(');
    const columns = embed ? select.replace(/,?\w+:\w+\(\*\)/, '') : select;
    const out = `select ${columns}${embed ? `, ${EMBEDS[path]}` : ''} from q`;
    const row = (cols: string[]) =>
      `select ${cols.join(', ')} from jsonb_populate_record(null::${table}, $${values.push(JSON.stringify(body))})`;
    const cols = Object.keys(body);
    let source: string;
    if (init?.method === 'POST') source = `insert into ${table} (${cols.join(', ')}) ${row(cols)} returning *`;
    else if (init?.method === 'PATCH') {
      const set = `update ${table} set (${cols.join(', ')}) = (${row(cols)})`;
      source = `${set} ${where(params, values)} returning ${columns === '*' ? '*' : columns}`;
    } else {
      const order = params.get('order')?.replace(/\.(asc|desc)/g, ' $1');
      const limit = Math.min(MAX_ROWS, Number(params.get('limit') ?? MAX_ROWS));
      source = `select ${columns} from ${table} ${where(params, values)} ${order ? `order by ${order}` : ''} limit ${limit}`;
    }
    query = `with q as (${source}) select coalesce(jsonb_agg(r), '[]') as j from (${out}) r`;
  }

  try {
    const [{ j }] = await db.as<{ j: unknown }>(who, query, values);
    if (!new Headers(init?.headers).get('accept')?.includes('pgrst.object')) return json(j);
    const rows = j as unknown[];
    return rows.length === 1 ? json(rows[0]) : json({ code: 'PGRST116', message: 'No rows' }, 406);
  } catch (e) {
    const { code, message } = e as { code?: string; message: string };
    return json({ code, message }, code === '42501' ? 403 : 400);
  }
}

/** El cliente de esa persona. `offline`: como si no hubiera internet. */
export function api(db: TestDb, who: Who, options: { email?: string; offline?: boolean } = {}): SupabaseClient {
  const client = createClient('http://base.test', 'llave', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      fetch: (input, init) =>
        options.offline ? Promise.reject(new TypeError('Failed to fetch')) : handle(db, who, input, init),
    },
  });
  const session = typeof who === 'string' ? null : { user: { id: who.id, email: options.email ?? 'jugador@prueba.test' } };
  client.auth.getSession = async () => ({ data: { session }, error: null }) as never;
  return client;
}
