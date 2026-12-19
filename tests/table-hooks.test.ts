import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_REGISTRATION_FILTERS,
  calculateAge,
  computeRegistrationKpis,
  filterRegistrations,
  sortRegistrations,
} from '../src/features/registrations/lib/table-utils';
import { registration as reg } from './support/fixtures';

const players = [
  reg({ id: 1, full_name: 'Zoe', payment_amount: 400, attendance_status: 'Presente', registered_at: '2026-12-01T12:00:00Z' }),
  reg({ id: 2, full_name: 'Ánder', payment_status: 'Pendiente', category_id: 12, ticket_code: 'ABCDE23456', registered_at: '2026-12-06T12:00:00Z' }),
  reg({ id: 3, full_name: 'Bet', payment_amount: 500, attendance_status: 'Ausente', registered_at: '2026-12-03T12:00:00Z' }),
];
const ids = (list: { id: number }[]) => list.map((r) => r.id);
const filter = (o: Partial<typeof DEFAULT_REGISTRATION_FILTERS>) =>
  ids(filterRegistrations(players, { ...DEFAULT_REGISTRATION_FILTERS, ...o }));

test('la edad cuenta solo los años cumplidos', () => {
  const ref = new Date('2026-12-08T00:00:00Z');
  assert.equal(calculateAge('2016-12-08', ref), 10);
  assert.equal(calculateAge('2016-12-09', ref), 9);
  assert.equal(calculateAge(null, ref), null);
});

test('los filtros se combinan y el boleto se busca con o sin guion', () => {
  assert.deepEqual(filter({}), [1, 2, 3]);
  assert.deepEqual(filter({ paymentStatus: 'Pagado', attendanceStatus: 'Presente' }), [1]);
  assert.deepEqual(filter({ categoryId: 12 }), [2]);
  assert.deepEqual(filter({ search: 'abcde-234' }), [2]);
  assert.deepEqual(filter({ search: 'zoe', categoryId: 12 }), []);
});

test('ordena por nombre en español o por fecha, sin tocar la lista original', () => {
  assert.deepEqual(ids(sortRegistrations(players, 'full_name', 'asc')), [2, 3, 1]);
  assert.deepEqual(ids(sortRegistrations(players, 'registered_at', 'desc')), [2, 3, 1]);
  assert.deepEqual(ids(players), [1, 2, 3]);
});

test('los totales cuentan como ingreso solo lo pagado', () => {
  assert.deepEqual(computeRegistrationKpis(players), {
    total: 3,
    paid: 2,
    pending: 1,
    present: 1,
    absent: 1,
    totalRevenueMxn: 900,
  });
});
