import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { OFFLINE } from '../src/core/lib/errors';
import * as store from '../src/features/tournaments/services/tournaments-store';
import { encryptToken, refundAsOrganizer } from '../supabase/functions/_shared/mercado-pago';
import { api } from './support/api';
import { openDb, type TestDb } from './support/db';

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();

const DATA = {
  name: 'Torneo de Otoño',
  date: at(30),
  registration_close_at: at(29),
  modality: 'Presencial',
  venue: 'Club',
  system: 'Suizo',
  rounds: 5,
  time_control: '10+5',
  prize_mxn: 1000,
};
const LIBRE = { name: 'Libre', age_filter: 'Libre', price_mxn: 200, spots_total: 10 };

interface Saved {
  id: number;
  slug: string;
  status: string;
  updated_at: string;
  categories: { id: number; name: string; spots_taken: number; spots_total: number; price_mxn: number }[];
}

let db: TestDb;
before(async () => {
  db = await openDb();
});
after(() => db.close());

let n = 0;
/** Cada prueba usa su propio organizador: así no comparten torneos. */
const newOrganizer = () => db.organizer(`org${++n}@prueba.test`);
const newBuyer = () => db.buyer(`jugador${++n}@prueba.test`);

type Person = { id: string };
async function save(
  who: Person,
  data: Record<string, unknown> = {},
  categories: Record<string, unknown>[] = [LIBRE],
  id: number | null = null,
  version: string | null = null
) {
  const [row] = await db.as<{ t: Saved }>(who, 'select public.save_tournament($1, $2, $3, $4) t', [
    JSON.stringify({ ...DATA, ...data }),
    JSON.stringify(categories),
    id,
    version,
  ]);
  return row.t;
}
const setStatus = (who: Person, id: number, status: string) =>
  db.as(who, 'update public.tournaments set status = $2 where id = $1 returning id', [id, status]);
const statusOf = async (id: number) =>
  (await db.sql<{ status: string }>('select status from public.tournaments where id = $1', [id]))[0].status;

async function published(data: Record<string, unknown> = {}, categories?: Record<string, unknown>[]) {
  const organizer = await newOrganizer();
  const tournament = await save(organizer, { name: `Torneo ${++n}`, ...data }, categories);
  await setStatus(organizer, tournament.id, 'Publicado');
  return { organizer, tournament };
}

/** Compra como lo hace la página: con el correo verificado y sin mandar datos de pago. */
async function buy(buyer: Person & { verified?: boolean }, t: Saved, extra: { curp?: string; name?: string; category?: number } = {}) {
  const [row] = await db.as<{ id: number; payment_status: string; payment_amount: string; ticket_code: string }>(
    buyer,
    `insert into public.registrations (tournament_id, category_id, user_id, full_name, email, phone, curp)
     values ($1, $2, $3, $4, 'otro@correo.test', '5512345678', $5) returning *`,
    [
      t.id,
      extra.category ?? t.categories[0].id,
      buyer.id,
      extra.name ?? 'Ana López García',
      extra.curp ?? `LOGA0001${String((++n % 28) + 1).padStart(2, '0')}MDF${'ABCDEFGHIJ'[n % 10]}${'ABCDEFGHIJ'[Math.floor(n / 10) % 10]}NA1`,
    ]
  );
  return row;
}

/** Cuenta conectada, cobro en línea encendido y un boleto con su cobro abierto. */
async function onlineCharge() {
  const { organizer, tournament } = await published();
  const account = 9000 + ++n;
  await db.sql(
    `insert into public.payment_accounts (owner_id, mp_user_id, access_token, expires_at) values ($1, $2, 'x', now() + interval '90 days')`,
    [organizer.id, account]
  );
  await db.as(organizer, 'update public.tournaments set online_payment = true where id = $1', [tournament.id]);
  const buyer = await newBuyer();
  const ticket = await buy(buyer, tournament);
  const [{ p }] = await db.as<{ p: { id: string; amount: number } }>('service_role', 'select public.payment_prepare($1, $2) p', [
    ticket.id,
    buyer.id,
  ]);
  const apply = async (status: string, mpId: number, amount = 200) =>
    (
      await db.as<{ r: string }>('service_role', "select public.payment_apply($1, $2, $3, $4, 'MXN', $5) r", [
        p.id, mpId, status, amount, account,
      ])
    )[0].r;
  return { organizer, tournament, buyer, ticket, account, charge: p, apply };
}

describe('guardar torneos', () => {
  test('un segundo torneo no se crea y el primero queda intacto', async () => {
    const organizer = await newOrganizer();
    const first = await save(organizer, { name: 'El primero' });
    await setStatus(organizer, first.id, 'Publicado');
    await assert.rejects(save(organizer, { name: 'El segundo' }), /Ya tienes un torneo activo/);
    assert.equal(await statusOf(first.id), 'Publicado');
  });

  test('nace como borrador: nadie más lo ve hasta publicarlo', async () => {
    const organizer = await newOrganizer();
    const t = await save(organizer);
    assert.equal(t.status, 'Borrador');
    const seen = () => db.as('anon', 'select id from public.tournaments where id = $1', [t.id]);
    assert.equal((await seen()).length, 0);
    await setStatus(organizer, t.id, 'Publicado');
    assert.equal((await seen()).length, 1);
  });

  test('si una categoría está mal no se guarda nada', async () => {
    const organizer = await newOrganizer();
    const t = await save(organizer, { name: 'Antes' });
    await assert.rejects(
      save(organizer, { name: 'Después' }, [{ ...LIBRE, id: t.categories[0].id, price_mxn: 999 }, { ...LIBRE, age_filter: 'Inventada' }], t.id)
    );
    const [row] = await db.sql<{ name: string; price: string; n: string }>(
      `select t.name, min(c.price_mxn) price, count(*) n from public.tournaments t
       join public.tournament_categories c on c.tournament_id = t.id where t.id = $1 group by 1`,
      [t.id]
    );
    assert.deepEqual([row.name, Number(row.price), Number(row.n)], ['Antes', 200, 1]);
  });

  test('una pestaña vieja no pisa lo que se guardó en otra', async () => {
    const organizer = await newOrganizer();
    const t = await save(organizer);
    const newer = await save(organizer, { rounds: 7 }, [{ ...LIBRE, id: t.categories[0].id }], t.id, t.updated_at);
    await assert.rejects(
      save(organizer, { rounds: 9 }, [{ ...LIBRE, id: t.categories[0].id }], t.id, t.updated_at),
      /cambió en otra pestaña/
    );
    await save(organizer, { rounds: 9 }, [{ ...LIBRE, id: t.categories[0].id }], t.id, newer.updated_at);
  });

  test('la fecha de cierre es obligatoria y no puede pasar del inicio', async () => {
    const organizer = await newOrganizer();
    await assert.rejects(save(organizer, { registration_close_at: null }), /cierre de venta/);
    await assert.rejects(save(organizer, { registration_close_at: at(31) }), /a más tardar cuando empieza/);
    const old = await save(organizer, { registration_close_at: at(-1) });
    await assert.rejects(setStatus(organizer, old.id, 'Publicado'), /cierre de venta ya pasó/);
  });

  test('una categoría con boletos no se quita ni queda con menos lugares', async () => {
    const { organizer, tournament: t } = await published();
    await buy(await newBuyer(), t);
    await buy(await newBuyer(), t);
    const category = { ...LIBRE, id: t.categories[0].id };
    await assert.rejects(save(organizer, {}, [{ ...LIBRE, name: 'Otra' }], t.id), /ya tiene boletos/);
    await assert.rejects(save(organizer, {}, [{ ...category, spots_total: 1 }], t.id), /no puede quedar con 1 lugares/);
    const saved = await save(organizer, {}, [{ ...category, spots_total: 2 }], t.id);
    assert.equal(saved.categories[0].spots_taken, 2);
  });

  test('nadie guarda el torneo de otro, ni un comprador crea uno', async () => {
    const { tournament: t } = await published();
    await assert.rejects(save(await newOrganizer(), {}, [LIBRE], t.id), /No encontramos ese torneo/);
    await assert.rejects(save(await newBuyer()), /Solo los organizadores/);
    const mine = await published();
    await assert.rejects(
      save(mine.organizer, {}, [{ ...LIBRE, id: t.categories[0].id }], mine.tournament.id),
      /no es de este torneo/
    );
  });
});

describe('enlaces', () => {
  test('salen cortos, sin acentos, y el repetido lleva número', async () => {
    const name = '¡Gran Torneo de Año Nuevo: Édición 2027!';
    const a = await save(await newOrganizer(), { name });
    assert.equal(a.slug, 'gran-torneo-de-ano-nuevo-edicion-2027');
    const other = await newOrganizer();
    const [{ s }] = await db.as<{ s: string }>(other, 'select public.tournament_slug($1) s', [name]);
    const b = await save(other, { name });
    assert.equal(b.slug, 'gran-torneo-de-ano-nuevo-edicion-2027-2');
    assert.equal(b.slug, s, 'el enlace que enseña el formulario es el que se guarda');
  });

  test('sigue al nombre mientras es borrador y se fija al publicar', async () => {
    const organizer = await newOrganizer();
    const t = await save(organizer, { name: 'Nombre con herror' });
    const categories = [{ ...LIBRE, id: t.categories[0].id }];
    const fixed = await save(organizer, { name: 'Nombre correcto' }, categories, t.id);
    assert.equal(fixed.slug, 'nombre-correcto');
    await setStatus(organizer, t.id, 'Publicado');
    assert.equal((await save(organizer, { name: 'Otro nombre' }, categories, t.id)).slug, 'nombre-correcto');
  });

  test('un nombre sin letras también tiene enlace', async () => {
    assert.match((await save(await newOrganizer(), { name: '♞♞♞' })).slug, /^torneo(-\d+)?$/);
  });
});

describe('archivar', () => {
  test('la app no puede borrar torneos, categorías ni boletos', async () => {
    const { organizer, tournament: t } = await published();
    for (const table of ['tournaments', 'tournament_categories', 'registrations']) {
      await assert.rejects(db.as(organizer, `delete from public.${table}`), /permission denied/);
    }
    assert.equal(await statusOf(t.id), 'Publicado');
  });

  test('se archiva y se recupera como borrador, pero no encima de otro activo', async () => {
    const organizer = await newOrganizer();
    const t = await save(organizer, { name: `Archivo ${++n}` });
    await setStatus(organizer, t.id, 'Archivado');
    const other = await save(organizer, { name: `Archivo ${++n}` });
    await assert.rejects(setStatus(organizer, t.id, 'Borrador'), /Ya tienes un torneo activo/);
    await setStatus(organizer, other.id, 'Archivado');
    await setStatus(organizer, t.id, 'Borrador');
    assert.equal(await statusOf(t.id), 'Borrador');
  });

  test('con boletos pagados primero hay que devolver el dinero', async () => {
    const { organizer, tournament: t } = await published();
    const ticket = await buy(await newBuyer(), t);
    const pay = (status: string) =>
      db.as(organizer, 'update public.registrations set payment_status = $2 where id = $1', [ticket.id, status]);
    await pay('Pagado');
    await assert.rejects(setStatus(organizer, t.id, 'Archivado'), /Hay boletos pagados/);
    await pay('Reembolsado');
    await setStatus(organizer, t.id, 'Archivado');
  });

  test('con un pago en curso espera, y un torneo finalizado no se reabre', async () => {
    const { organizer, tournament: t } = await onlineCharge();
    await assert.rejects(setStatus(organizer, t.id, 'Archivado'), /pagando en este momento/);
    await setStatus(organizer, t.id, 'Finalizado');
    await assert.rejects(setStatus(organizer, t.id, 'Publicado'), /no puede pasar/);
    await assert.rejects(save(organizer, {}, [LIBRE], t.id), /solo de consulta/);
  });
});

describe('venta', () => {
  const pause = (who: Person, id: number, paused: boolean) =>
    db.as(who, 'update public.tournaments set sale_paused = $2 where id = $1', [id, paused]);

  test('en pausa no se vende, pero el boleto se ve y el escáner funciona', async () => {
    const { organizer, tournament: t } = await published({}, [{ ...LIBRE, price_mxn: 0 }]);
    const buyer = await newBuyer();
    const ticket = await buy(buyer, t);
    const [{ token }] = await db.as<{ token: string }>(organizer, 'select public.reset_checkin_link($1) token', [t.id]);
    await pause(organizer, t.id, true);
    await assert.rejects(buy(await newBuyer(), t), /en pausa/);
    assert.equal((await db.as(buyer, 'select id from public.registrations')).length, 1);
    assert.equal((await db.as('anon', 'select id from public.tournaments where id = $1', [t.id])).length, 1);
    const [{ r }] = await db.as<{ r: { status: string } }>('anon', 'select public.scanner_check_in($1, $2) r', [token, ticket.ticket_code]);
    assert.equal(r.status, 'valid');
    await pause(organizer, t.id, false);
    await buy(await newBuyer(), t);
  });

  test('pasada la fecha de cierre no se vende', async () => {
    const { tournament: t } = await published();
    await db.sql("update public.tournaments set registration_close_at = now() - interval '1 minute' where id = $1", [t.id]);
    await assert.rejects(buy(await newBuyer(), t), /ya cerró/);
  });

  test('el comprador no decide precio, pago ni correo', async () => {
    const { tournament: t } = await published();
    const buyer = await newBuyer();
    await assert.rejects(
      db.as(buyer, `insert into public.registrations (tournament_id, category_id, user_id, full_name, email, payment_status)
        values ($1, $2, $3, 'Ana López García', 'a@b.c', 'Pagado')`, [t.id, t.categories[0].id, buyer.id]),
      /permission denied/
    );
    const ticket = await buy(buyer, t);
    assert.deepEqual([ticket.payment_status, Number(ticket.payment_amount)], ['Pendiente', 200]);
    const [{ email }] = await db.sql<{ email: string }>('select email from public.registrations where id = $1', [ticket.id]);
    assert.match(email, /@prueba\.test$/);
  });

  test('un boleto por correo y un lugar por boleto', async () => {
    const { tournament: t } = await published({}, [{ ...LIBRE, spots_total: 2 }]);
    const buyer = await newBuyer();
    await buy(buyer, t);
    await assert.rejects(buy(buyer, t), /registrations_tournament_user_key/);
    await buy(await newBuyer(), t);
    await assert.rejects(buy(await newBuyer(), t), /No hay cupos/);
  });

  test('exige correo verificado, nombre de la CURP y edad de la categoría', async () => {
    const { tournament: t } = await published({}, [LIBRE, { ...LIBRE, name: 'Sub-12', age_filter: 'Sub-12', max_age: 12 }]);
    const buyer = await newBuyer();
    await assert.rejects(buy({ ...buyer, verified: false }, t), /row-level security/);
    await assert.rejects(buy(buyer, t, { name: 'Pedro Ruiz Soto' }), /no coincide con la CURP/);
    await assert.rejects(buy(buyer, t, { category: t.categories[1].id }), /edad del jugador/);
  });
});

describe('quién ve qué', () => {
  test('cada comprador ve su boleto y cada organizador los de su torneo', async () => {
    const { organizer, tournament: t } = await published();
    const [one, two] = [await newBuyer(), await newBuyer()];
    await buy(one, t);
    await buy(two, t);
    const visible = async (who: Person | 'anon') =>
      (await db.as(who, 'select id from public.registrations where tournament_id = $1', [t.id])).length;
    assert.equal(await visible(organizer), 2);
    assert.equal(await visible(one), 1);
    assert.equal(await visible(await newOrganizer()), 0);
    await assert.rejects(visible('anon'), /permission denied/);
  });

  test('otro organizador no cambia el torneo ni sus boletos, y el token no se lee', async () => {
    const { organizer, tournament: t } = await published();
    const ticket = await buy(await newBuyer(), t);
    const stranger = await newOrganizer();
    assert.equal((await setStatus(stranger, t.id, 'Archivado')).length, 0);
    assert.equal(
      (await db.as(stranger, "update public.registrations set payment_status = 'Pagado' where id = $1 returning id", [ticket.id])).length, 0);
    await assert.rejects(db.as(organizer, 'select checkin_token from public.tournaments'), /permission denied/);
    await assert.rejects(
      db.as(organizer, "update public.registrations set payment_reference = 'MP-1' where id = $1", [ticket.id]), /permission denied/);
    for (const table of ['payments', 'payment_accounts', 'payment_oauth_states']) {
      await assert.rejects(db.as(organizer, `select * from public.${table}`), /permission denied/);
    }
  });
});

describe('pagos y devoluciones', () => {
  test('el pago confirma el boleto una sola vez y solo por el monto exacto', async () => {
    const { ticket, apply } = await onlineCharge();
    assert.equal(await apply('approved', 70_001, 1), 'mismatch');
    assert.equal(await apply('approved', 70_001), 'paid');
    assert.equal(await apply('approved', 70_001), 'none');
    assert.equal(await apply('approved', 70_002), 'refund', 'un segundo pago se devuelve');
    const [r] = await db.sql<{ payment_status: string; payment_reference: string }>(
      'select payment_status, payment_reference from public.registrations where id = $1', [ticket.id]);
    assert.deepEqual(r, { payment_status: 'Pagado', payment_reference: 'MP-70001' });
  });

  test('lo pagado con Mercado Pago no se marca devuelto a mano', async () => {
    const { organizer, ticket, apply } = await onlineCharge();
    await apply('approved', 71_001);
    await assert.rejects(
      db.as(organizer, "update public.registrations set payment_status = 'Reembolsado' where id = $1", [ticket.id]),
      /Devuélvelo desde Administración/
    );
    await db.as(organizer, "update public.registrations set attendance_status = 'Presente' where id = $1", [ticket.id]);
  });

  test('al devolver se libera el lugar y la misma persona puede comprar otra vez', async () => {
    const { tournament: t, buyer, ticket, apply } = await onlineCharge();
    await apply('approved', 72_001);
    assert.equal(await apply('refunded', 72_001), 'refunded');
    const taken = async () =>
      (await db.sql<{ s: number }>('select spots_taken s from public.tournament_categories where id = $1', [t.categories[0].id]))[0].s;
    assert.equal(await taken(), 0);
    const [{ curp }] = await db.sql<{ curp: string }>('select curp from public.registrations where id = $1', [ticket.id]);
    await buy(buyer, t, { curp });
    assert.equal(await taken(), 1);
  });

  test('una devolución pendiente se reintenta después de 3 días; un cobro sin pagar no', async () => {
    const due = await onlineCharge();
    const open = await onlineCharge();
    await db.sql("update public.registrations set payment_status = 'Exento' where id = $1", [due.ticket.id]);
    assert.equal(await due.apply('approved', 73_001), 'refund');
    await db.sql("update public.payments set preference_id = 'x', created_at = now() - interval '10 days' where id = any($1)", [
      [due.charge.id, open.charge.id],
    ]);
    const ids = (await db.as<{ id: string }>('service_role', 'select id from public.payments_to_review(50)')).map((r) => r.id);
    assert.ok(ids.includes(due.charge.id));
    assert.ok(!ids.includes(open.charge.id));
  });

  test('al desconectar Mercado Pago no estorban los torneos terminados', async () => {
    const { organizer, tournament: t, apply } = await onlineCharge();
    await apply('approved', 74_001);
    await setStatus(organizer, t.id, 'Finalizado');
    await db.as(organizer, 'select public.disconnect_payment_account()');
  });
});

describe('devolver desde el panel', () => {
  const cfg = { clientId: '1', clientSecret: 'a', webhookSecret: 'b', siteUrl: '', functionsUrl: '', testSite: true };

  /** Cobro aprobado y un Mercado Pago de mentira que anota lo que se le pide. */
  async function paidCharge(mpId: number, reply: { refund?: number; onRefund?: () => Promise<unknown> } = {}) {
    const c = await onlineCharge();
    await c.apply('approved', mpId);
    await db.sql('update public.payment_accounts set access_token = $2 where owner_id = $1', [
      c.organizer.id,
      await encryptToken(cfg, 'token-vendedor'),
    ]);
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${new URL(input).pathname}`);
      assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer token-vendedor');
      if (method === 'POST') {
        await reply.onRefund?.();
        const status = reply.refund ?? 201;
        return new Response(JSON.stringify(status === 201 ? { id: 1 } : { message: 'insufficient balance' }), { status });
      }
      const pay = { id: mpId, status: 'approved', transaction_amount: 200, currency_id: 'MXN', collector_id: c.account, external_reference: c.charge.id };
      return new Response(JSON.stringify(pay));
    }) as typeof fetch;
    const state = async () => {
      const [r] = await db.sql<{ p: string; t: string }>(
        'select p.status p, r.payment_status t from public.payments p join public.registrations r on r.id = p.registration_id where p.id = $1',
        [c.charge.id]
      );
      return `${r.p}/${r.t}`;
    };
    const refund = async (who: Person, input: object) => {
      try {
        return await refundAsOrganizer(api(db, 'service_role'), cfg, who.id, input);
      } finally {
        globalThis.fetch = realFetch;
      }
    };
    return { ...c, calls, state, refund };
  }

  test('devuelve el dinero y marca el boleto, por cobro o por boleto', async () => {
    const a = await paidCharge(80_001);
    await a.refund(a.organizer, { payment_id: a.charge.id });
    assert.deepEqual(a.calls, ['GET /v1/payments/80001', 'POST /v1/payments/80001/refunds']);
    assert.equal(await a.state(), 'refunded/Reembolsado');

    const b = await paidCharge(80_002);
    await b.refund(b.organizer, { registration_id: b.ticket.id });
    assert.equal(await b.state(), 'refunded/Reembolsado');
  });

  test('si Mercado Pago la rechaza, el boleto sigue pagado', async () => {
    const c = await paidCharge(81_001, { refund: 400 });
    await assert.rejects(c.refund(c.organizer, { payment_id: c.charge.id }), /saldo suficiente/);
    assert.equal(await c.state(), 'approved/Pagado');
  });

  test('repetirla no vuelve a pedir el dinero', async () => {
    const c = await paidCharge(82_001);
    await c.apply('refunded', 82_001);
    assert.deepEqual(await c.refund(c.organizer, { payment_id: c.charge.id }), { ok: true });
    assert.deepEqual(c.calls, []);
  });

  test('no importa si el aviso de Mercado Pago llega antes que la respuesta', async () => {
    const reply: { onRefund?: () => Promise<unknown> } = {};
    const c = await paidCharge(83_001, reply);
    reply.onRefund = () => c.apply('refunded', 83_001);
    assert.deepEqual(await c.refund(c.organizer, { payment_id: c.charge.id }), { ok: true });
    assert.equal(await c.state(), 'refunded/Reembolsado');
  });

  test('nadie devuelve cobros de otro organizador', async () => {
    const c = await paidCharge(84_001);
    const other = await newOrganizer();
    await assert.rejects(c.refund(other, { payment_id: c.charge.id }), /no tiene dinero que devolver/);
    await assert.rejects(c.refund(c.organizer, { payment_id: 'x' }), /Pago no válido/);
    assert.deepEqual(c.calls, []);
    assert.equal(await c.state(), 'approved/Pagado');
  });
});

describe('lo que usa el panel', () => {
  const input = { ...DATA, end_date: null, rules: null, organizer: 'Club' } as Parameters<typeof store.saveTournament>[0];
  const cats = [{ ...LIBRE, min_age: null, max_age: null }] as Parameters<typeof store.saveTournament>[1];

  test('crear, publicar, pausar, archivar y recuperar', async () => {
    const org = await newOrganizer();
    const client = api(db, org);
    assert.deepEqual(await store.getActiveTournament(org.id, client), { data: null, error: null });

    const { data: t, error } = await store.saveTournament(input, cats, undefined, client);
    assert.equal(error, null);
    assert.equal(t?.status, 'Borrador');
    assert.equal(await store.previewSlug(input.name, t!.id, client), t!.slug);

    const published = await store.updateTournament(t!.id, { status: 'Publicado' }, client);
    assert.ok(published.data?.published_at);
    assert.equal((await store.updateTournament(t!.id, { sale_paused: true }, client)).data?.sale_paused, true);
    assert.equal((await store.getTournamentBySlug(t!.slug, api(db, 'anon'))).data?.sale_paused, true);

    assert.equal((await store.updateTournament(t!.id, { status: 'Archivado' }, client)).data?.status, 'Archivado');
    assert.equal((await store.getActiveTournament(org.id, client)).data, null);
    const past = await store.getPastTournaments(org.id, client);
    assert.deepEqual(past.data?.map((p) => [p.id, p.categories?.length]), [[t!.id, 1]]);
    assert.equal((await store.updateTournament(t!.id, { status: 'Borrador' }, client)).data?.status, 'Borrador');
  });

  test('una versión vieja no pisa a la nueva, y el mensaje lo explica', async () => {
    const org = await newOrganizer();
    const client = api(db, org);
    const { data: old } = await store.saveTournament(input, cats, undefined, client);
    const withIds = old!.categories!.map(({ id, name, age_filter, min_age, max_age, price_mxn, spots_total }) => ({
      id, name, age_filter, min_age, max_age, price_mxn, spots_total,
    }));
    assert.equal((await store.saveTournament({ ...input, rounds: 6 }, withIds, old!, client)).data?.rounds, 6);
    assert.match((await store.saveTournament({ ...input, rounds: 9 }, withIds, old!, client)).error ?? '', /otra pestaña/);
    assert.equal((await store.getActiveTournament(org.id, client)).data?.rounds, 6);
  });

  test('un fallo de red es un error, no «no tienes torneo» ni «no hay jugadores»', async () => {
    const org = await newOrganizer();
    const offline = api(db, org, { offline: true });
    const failed = { data: null, error: OFFLINE };
    assert.deepEqual(await store.getActiveTournament(org.id, offline), failed);
    assert.deepEqual(await store.getPastTournaments(org.id, offline), failed);
    assert.deepEqual(await store.getTournamentRegistrations(1, offline), failed);
    assert.match((await store.getTournamentRegistrations(1, api(db, 'anon'))).error ?? '', /sesión/);
  });

  test('entrega a todos los jugadores aunque pasen de mil', async () => {
    const { organizer, tournament: t } = await published();
    await db.sql('set session_replication_role = replica'); // sin disparadores: solo interesa la lectura
    await db.sql(
      `insert into public.registrations (tournament_id, category_id, user_id, full_name, email, ticket_code, payment_status)
       select $1, $2, gen_random_uuid(), 'Jugador ' || i, 'j' || i || '@prueba.test', 'T' || lpad(i::text, 9, '0'), 'Exento'
       from generate_series(1, 1005) i`,
      [t.id, t.categories[0].id]
    );
    await db.sql('set session_replication_role = origin');
    const { data } = await store.getTournamentRegistrations(t.id, api(db, organizer));
    assert.equal(new Set(data?.map((r) => r.id)).size, 1005);
    assert.equal(data?.[0].category?.name, 'Libre');
  });

  test('el segundo boleto con el mismo correo se reconoce; otro correo sí compra', async () => {
    const { organizer, tournament: t } = await published();
    const order = {
      tournament_id: t.id,
      category_id: t.categories[0].id,
      full_name: 'Ana López García',
      phone: '5512345678',
      date_of_birth: '2000-01-15',
      curp: 'LOGA000115MDFPRNA1',
    };
    const first = api(db, await newBuyer());
    const bought = await store.createRegistration(order, first);
    assert.equal(bought.error, null);
    const again = await store.createRegistration({ ...order, curp: 'LOGA000115MDFPRNA2' }, first);
    assert.equal(again.alreadyHasTicket, true);
    assert.deepEqual((await store.getMyTickets(t.id, first)).data?.map((r) => r.id), [bought.data!.id]);

    const second = api(db, await newBuyer());
    assert.deepEqual((await store.getMyTickets(t.id, second)).data, []);
    const repeated = await store.createRegistration(order, second);
    assert.match(repeated.error ?? '', /CURP/);
    assert.ok(!repeated.alreadyHasTicket);
    assert.equal((await store.createRegistration({ ...order, curp: 'LOGA000115MDFPRNA3' }, second)).error, null);

    const saved = await store.updateRegistration(bought.data!.id, { attendance_status: 'Presente' }, api(db, organizer));
    assert.equal(saved.data?.attendance_status, 'Presente');
  });
});

test('la actualización conserva los torneos que ya existían', async () => {
  const old = await openDb({ until: '20261219010000' });
  try {
    const { id } = await old.organizer('viejo@prueba.test');
    const insert = (slug: string, status: string, close: string | null) =>
      old.sql(
        `insert into public.tournaments (owner_id, slug, name, description, rules, date, modality, system, time_control, status,
           registration_close_at, prize_money, prize_mxn, start_date)
         values ($1, $2, 'Viejo', 'Reglas', null, '2027-05-01T16:00:00Z', 'Presencial', 'Suizo', '10+5', $3, $4, 500, null, '2027-05-01')`,
        [id, slug, status, close]
      );
    await insert('a', 'Publicado', null);
    await insert('b', 'Cancelado', '2027-06-01T00:00:00Z');
    await old.migrateRest();
    const rows = await old.sql<Record<string, unknown>>(
      `select slug, status, rules, prize_mxn::int prize, registration_close_at = date as closes, published_at is not null as live
       from public.tournaments order by slug`
    );
    assert.deepEqual(rows, [
      { slug: 'a', status: 'Publicado', rules: 'Reglas', prize: 500, closes: true, live: true },
      { slug: 'b', status: 'Archivado', rules: 'Reglas', prize: 500, closes: true, live: true },
    ]);
  } finally {
    await old.close();
  }
});
