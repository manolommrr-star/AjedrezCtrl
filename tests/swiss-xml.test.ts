import assert from 'node:assert/strict';
import test from 'node:test';
import { buildExportFilename } from '../src/features/registrations/lib/export-utils';
import {
  generateSwissManagerResultsXml,
  generateSwissManagerXml,
  validateForSwissManager,
} from '../src/features/tournaments/utils/export-torneo-xml';
import type { Registration, Tournament } from '../src/core/types/supabase';

function makeTournament(overrides: Partial<Tournament> = {}): Tournament {
  return {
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
    time_control: '90+30',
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
    timeControl: '90+30',
    prize: '$ 15,000 MXN',
    registrationOpenAt: null,
    registrationCloseAt: null,
    maxParticipants: null,
    requireApproval: false,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    categories: [],
    ...overrides,
  };
}

function makeRegistration(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 1,
    tournament_id: 5,
    category_id: 11,
    user_id: 'u1',
    full_name: 'Mateo Silva',
    email: 'mateo@test.com',
    phone: null,
    date_of_birth: '2004-02-10',
    club: 'Club Norte',
    payment_status: 'Pagado',
    ticket_code: 'K7QFM2XA9P',
    payment_reference: null,
    payment_amount: 450,
    paid_at: null,
    attendance_status: 'Pendiente',
    checked_in_at: null,
    registered_at: '2026-12-03T10:00:00Z',
    updated_at: '2026-12-03T10:00:00Z',
    tournamentId: 5,
    categoryId: 11,
    userId: 'u1',
    fullName: 'Mateo Silva',
    dateOfBirth: '2004-02-10',
    paymentStatus: 'Pagado',
    paymentReference: null,
    paymentAmount: 450,
    paidAt: null,
    attendanceStatus: 'Pendiente',
    checkedInAt: null,
    registeredAt: '2026-12-03T10:00:00Z',
    updatedAt: '2026-12-03T10:00:00Z',
    ...overrides,
  };
}

test('generateSwissManagerXml builds tournament metadata and players sorted by name', () => {
  const tournament = makeTournament({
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
  });
  const registrations = [
    makeRegistration({ id: 1, full_name: 'Mateo Silva' }),
    makeRegistration({ id: 2, full_name: 'Elena Torres' }),
  ];

  const xml = generateSwissManagerXml(tournament, registrations);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<Players>'));
  assert.ok(xml.endsWith('</Players>'));
  assert.ok(
    xml.includes(
      '<Player PlayerUniqueId="1" Lastname="Torres" Firstname="Elena" Federation="MEX" Birthday="20040210" FIDEId="" Group="Libre" Club="Club Norte"/>'
    )
  );
  assert.ok(
    xml.includes(
      '<Player PlayerUniqueId="2" Lastname="Silva" Firstname="Mateo" Federation="MEX" Birthday="20040210" FIDEId="" Group="Libre" Club="Club Norte"/>'
    )
  );
});

test('generateSwissManagerXml escapes XML special characters', () => {
  const registrations = [
    makeRegistration({ full_name: "Jean D'Arc & <Pawns>" }),
  ];

  const xml = generateSwissManagerXml(makeTournament(), registrations);

  assert.ok(xml.includes('Lastname="&lt;Pawns&gt;"'));
  assert.ok(xml.includes('Firstname="Jean D&apos;Arc &amp;"'));
  assert.ok(!xml.includes('<Pawns>'));
});

test('generateSwissManagerXml handles empty registrations', () => {
  const xml = generateSwissManagerXml(makeTournament(), []);

  assert.ok(xml.includes('<Players/>'));
  assert.ok(generateSwissManagerXml(null, []).includes('<Players/>'));
});

test('generateSwissManagerXml honours federation option and defaults group', () => {
  const xml = generateSwissManagerXml(makeTournament(), [makeRegistration()], {
    federation: 'ARG',
  });

  assert.ok(xml.includes('Federation="ARG"'));
  assert.ok(xml.includes('Group="General"'));
});

test('buildExportFilename supports xml extension', () => {
  const filename = buildExportFilename(
    'suizo-abierto-cdmx-2026',
    'xml',
    new Date('2026-12-08T18:00:00Z')
  );
  assert.equal(filename, 'suizo-abierto-cdmx-2026-2026-12-08.xml');
});

test('validateForSwissManager lists missing tournament fields and rounds mismatch', () => {
  const result = validateForSwissManager(
    makeTournament(),
    [makeRegistration({ full_name: 'Mateo Silva' })],
    2
  );
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.missing.some((m) => m.includes('organizador')));
    // Un torneo de un día no lleva fecha de fin.
    assert.ok(!result.missing.some((m) => m.includes('fecha de fin')));
    assert.ok(result.missing.some((m) => m.includes('rondas guardadas (2)')));
  }
});

test('validateForSwissManager passes when complete without FIDE ids', () => {
  const complete = makeTournament({
    organizer: 'Club Ajedrez Local',
    start_date: '2026-12-12',
    end_date: '2026-12-19',
    prize_money: 25000,
  });

  const valid = validateForSwissManager(
    complete,
    [makeRegistration()],
    complete.rounds
  );
  assert.deepEqual(valid, { ok: true });
});

test('generateSwissManagerXml emits empty FIDEId and results use official format', () => {
  const registrations = [
    makeRegistration({ id: 1, full_name: 'Mateo Silva' }),
    makeRegistration({ id: 2, full_name: 'Elena Torres' }),
  ];

  const xml = generateSwissManagerXml(makeTournament(), registrations);
  assert.ok(xml.includes('FIDEId=""'));

  const resultsXml = generateSwissManagerResultsXml(registrations, [
    {
      id: 10,
      tournament_id: 5,
      number: 1,
      start_time: null,
      end_time: null,
      created_at: '2026-12-12T00:00:00Z',
      updated_at: '2026-12-12T00:00:00Z',
      tournamentId: 5,
      startTime: null,
      endTime: null,
      games: [
        {
          id: 100,
          round_id: 10,
          white_id: 2,
          black_id: 1,
          result: '1/2-1/2',
          created_at: '2026-12-12T00:00:00Z',
          updated_at: '2026-12-12T00:00:00Z',
          roundId: 10,
          whiteId: 2,
          blackId: 1,
        },
      ],
    },
  ]);

  assert.ok(resultsXml.includes('<Results>'));
  assert.ok(
    resultsXml.includes(
      '<Result Round="1" PlayerWhiteUniqueId="1" PlayerBlackUniqueId="2" Res="1/2"/>'
    )
  );
});
