import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import {
  buildExportFilename,
  buildTournamentWorkbook,
  generateStandardCsv,
  generateTournamentExcelBuffer,
} from '../src/features/registrations/lib/export-utils';
import type { Registration, Tournament } from '../src/core/types/supabase';

const mockTournament: Tournament = {
  id: 5,
  owner_id: 'owner-1',
  slug: 'abierto-cdmx-2026',
  name: 'Abierto CDMX 2026',
  description: null,
  date: '2026-12-12T18:00:00Z',
  modality: 'Presencial',
  venue: 'Club Central',
  system: 'Suizo',
  rounds: 7,
  time_control: '10+5 Rápido',
  prize_mxn: 15000,
  rules: null,
  status: 'Publicado',
  registration_open_at: null,
  registration_close_at: null,
  max_participants: null,
  require_approval: false,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ownerId: 'owner-1',
  timeControl: '10+5 Rápido',
  prize: '$ 15,000 MXN',
  registrationOpenAt: null,
  registrationCloseAt: null,
  maxParticipants: null,
  requireApproval: false,
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  categories: [
    {
      id: 11,
      tournament_id: 5,
      name: 'Libre',
      description: null,
      age_filter: 'Libre',
      min_age: null,
      max_age: null,
      price_mxn: 450,
      spots_total: 40,
      spots_taken: 2,
      is_active: true,
      created_at: '2026-12-01T00:00:00Z',
      updated_at: '2026-12-01T00:00:00Z',
      tournamentId: 5,
      ageFilter: 'Libre',
      minAge: null,
      maxAge: null,
      priceMxn: 450,
      spotsTotal: 40,
      spotsTaken: 2,
      isActive: true,
      createdAt: '2026-12-01T00:00:00Z',
      updatedAt: '2026-12-01T00:00:00Z',
    },
  ],
};

const mockRegistrations: Registration[] = [
  {
    id: 1,
    tournament_id: 5,
    category_id: 11,
    user_id: 'u1',
    full_name: 'Mateo Silva',
    email: 'mateo@test.com',
    phone: '5511112222',
    date_of_birth: '2004-02-10',
    club: 'Club Norte',
    payment_status: 'Pagado',
    ticket_code: 'K7QFM2XA9P',
    payment_reference: 'REF-1',
    payment_amount: 450,
    paid_at: '2026-12-03T10:00:00Z',
    attendance_status: 'Presente',
    checked_in_at: '2026-12-08T15:00:00Z',
    registered_at: '2026-12-03T10:00:00Z',
    updated_at: '2026-12-08T15:00:00Z',
    tournamentId: 5,
    categoryId: 11,
    userId: 'u1',
    fullName: 'Mateo Silva',
    dateOfBirth: '2004-02-10',
    paymentStatus: 'Pagado',
    paymentReference: 'REF-1',
    paymentAmount: 450,
    paidAt: '2026-12-03T10:00:00Z',
    attendanceStatus: 'Presente',
    checkedInAt: '2026-12-08T15:00:00Z',
    registeredAt: '2026-12-03T10:00:00Z',
    updatedAt: '2026-12-08T15:00:00Z',
  },
  {
    id: 2,
    tournament_id: 5,
    category_id: 11,
    user_id: 'u2',
    full_name: 'Elena Torres',
    email: 'elena@test.com',
    phone: null,
    date_of_birth: '2002-09-20',
    club: 'Club Sur',
    payment_status: 'Pendiente',
    ticket_code: 'K7QFM2XA9P',
    payment_reference: null,
    payment_amount: 450,
    paid_at: null,
    attendance_status: 'Pendiente',
    checked_in_at: null,
    registered_at: '2026-12-04T10:00:00Z',
    updated_at: '2026-12-04T10:00:00Z',
    tournamentId: 5,
    categoryId: 11,
    userId: 'u2',
    fullName: 'Elena Torres',
    dateOfBirth: '2002-09-20',
    paymentStatus: 'Pendiente',
    paymentReference: null,
    paymentAmount: 450,
    paidAt: null,
    attendanceStatus: 'Pendiente',
    checkedInAt: null,
    registeredAt: '2026-12-04T10:00:00Z',
    updatedAt: '2026-12-04T10:00:00Z',
  },
];

test('buildExportFilename appends ISO date stamp', () => {
  const filename = buildExportFilename(
    'Abierto CDMX 2026',
    'xlsx',
    new Date('2026-12-08T18:00:00Z')
  );
  assert.equal(filename, 'abierto-cdmx-2026-2026-12-08.xlsx');
});

test('buildTournamentWorkbook creates 4 sheets and valid XLSX binary output', () => {
  const wb = buildTournamentWorkbook(mockTournament, mockRegistrations);
  assert.deepEqual(wb.SheetNames, [
    'Participantes',
    'Resumen',
    'Categorias',
    'Asistencia',
  ]);

  const buffer = generateTournamentExcelBuffer(
    mockTournament,
    mockRegistrations
  );
  assert.ok(buffer.byteLength > 100);
  // XLSX files are ZIP containers starting with "PK"
  assert.equal(buffer[0], 0x50);
  assert.equal(buffer[1], 0x4b);

  const parsed = XLSX.read(buffer, { type: 'array' });
  assert.equal(parsed.SheetNames.length, 4);
});

test('generateStandardCsv outputs comma-delimited registration rows', () => {
  const csv = generateStandardCsv(mockRegistrations);
  assert.ok(csv.includes('K7QFM-2XA9P,Mateo Silva,mateo@test.com'));
});
