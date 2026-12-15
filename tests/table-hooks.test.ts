import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateAge,
  computeRegistrationKpis,
  DEFAULT_REGISTRATION_FILTERS,
  filterRegistrations,
  matchesAgeGroup,
  paginateItems,
  sortRegistrations,
} from '../src/features/registrations/lib/table-utils';
import type { Registration } from '../src/core/types/supabase';

function reg(overrides: Partial<Registration>): Registration {
  return {
    id: 1,
    tournament_id: 1,
    category_id: 10,
    user_id: 'u1',
    full_name: 'Jugador Uno',
    email: 'uno@test.com',
    phone: null,
    date_of_birth: '2010-01-01',
    club: 'Club A',
    payment_status: 'Pagado',
    ticket_code: 'K7QFM2XA9P',
    payment_reference: null,
    payment_amount: 300,
    paid_at: null,
    attendance_status: 'Pendiente',
    checked_in_at: null,
    registered_at: '2026-12-05T10:00:00Z',
    updated_at: '2026-12-05T10:00:00Z',
    tournamentId: 1,
    categoryId: 10,
    userId: 'u1',
    fullName: 'Jugador Uno',
    dateOfBirth: '2010-01-01',
    paymentStatus: 'Pagado',
    paymentReference: null,
    paymentAmount: 300,
    paidAt: null,
    attendanceStatus: 'Pendiente',
    checkedInAt: null,
    registeredAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z',
    ...overrides,
  };
}

test('calculateAge and matchesAgeGroup classify sub12, sub18, adult and senior accurately', () => {
  const ref = new Date('2026-12-08T00:00:00Z');
  assert.equal(calculateAge('2016-06-01', ref), 10);
  assert.equal(matchesAgeGroup('2016-06-01', 'sub12', ref), true);
  assert.equal(matchesAgeGroup('2010-06-01', 'sub18', ref), true);
  assert.equal(matchesAgeGroup('2000-06-01', 'adult', ref), true);
  assert.equal(matchesAgeGroup('1970-06-01', 'senior', ref), true);
  assert.equal(matchesAgeGroup('2016-06-01', 'senior', ref), false);
});

test('filterRegistrations applies combined payment, attendance, age, date, and search filters', () => {
  const ref = new Date('2026-12-08T00:00:00Z');
  const dataset = [
    reg({
      id: 1,
      full_name: 'Carlos Méndez',
      email: 'carlos@club.mx',
      payment_status: 'Pagado',
      attendance_status: 'Presente',
      date_of_birth: '2015-05-01',
      registered_at: '2026-12-01T12:00:00Z',
    }),
    reg({
      id: 2,
      full_name: 'Lucía Ramírez',
      email: 'lucia@club.mx',
      payment_status: 'Pendiente',
      attendance_status: 'Pendiente',
      date_of_birth: '1995-03-10',
      registered_at: '2026-12-06T12:00:00Z',
    }),
  ];

  const filtered = filterRegistrations(
    dataset,
    {
      ...DEFAULT_REGISTRATION_FILTERS,
      search: 'carlos',
      paymentStatus: 'Pagado',
      attendanceStatus: 'Presente',
      ageGroup: 'sub12',
      dateFrom: '2026-12-01',
      dateTo: '2026-12-03',
    },
    ref
  );

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 1);
});

test('sortRegistrations, paginateItems, and computeRegistrationKpis work consistently', () => {
  const dataset = [
    reg({ id: 1, full_name: 'Zoe', payment_status: 'Pagado', payment_amount: 400, attendance_status: 'Presente' }),
    reg({ id: 2, full_name: 'Ana', payment_status: 'Pendiente', payment_amount: 300, attendance_status: 'Pendiente' }),
    reg({ id: 3, full_name: 'Bet', payment_status: 'Pagado', payment_amount: 500, attendance_status: 'Ausente' }),
  ];

  const sortedByName = sortRegistrations(dataset, 'full_name', 'asc');
  assert.deepEqual(sortedByName.map((r) => r.full_name), ['Ana', 'Bet', 'Zoe']);

  const page2 = paginateItems(sortedByName, 2, 2);
  assert.equal(page2.totalPages, 2);
  assert.equal(page2.items.length, 1);
  assert.equal(page2.items[0].full_name, 'Zoe');

  const kpis = computeRegistrationKpis(dataset);
  assert.deepEqual(kpis, {
    total: 3,
    paid: 2,
    pending: 1,
    present: 1,
    absent: 1,
    totalRevenueMxn: 900,
  });
});
