import assert from 'node:assert/strict';
import test from 'node:test';
import { toSellerTournament } from '../src/core/types/supabase';
import type { Tournament } from '../src/core/types/supabase';

function deriveFlow(t: Tournament | null): 'idle' | 'draft' | 'published' {
  if (!t) return 'idle';
  return t.status === 'Publicado' ? 'published' : 'draft';
}

test('linear tournament flow transitions strictly across idle -> draft -> published', () => {
  assert.equal(deriveFlow(null), 'idle');

  const draftTournament: Tournament = {
    id: 1,
    owner_id: 'owner-1',
    slug: 'torneo-1',
    name: 'Torneo 1',
    description: null,
    date: '2026-12-12T18:00:00Z',
    modality: 'Presencial',
    venue: 'Club',
    system: 'Suizo',
    rounds: 7,
    time_control: '10+5 Rápido',
    prize_mxn: 10000,
    rules: null,
    status: 'Borrador',
    registration_open_at: null,
    registration_close_at: null,
    max_participants: null,
    require_approval: false,
    created_at: '2026-12-01T00:00:00Z',
    updated_at: '2026-12-01T00:00:00Z',
    ownerId: 'owner-1',
    timeControl: '10+5 Rápido',
    prize: '$ 10,000 MXN',
    registrationOpenAt: null,
    registrationCloseAt: null,
    maxParticipants: null,
    requireApproval: false,
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };

  assert.equal(deriveFlow(draftTournament), 'draft');

  const publishedTournament: Tournament = {
    ...draftTournament,
    status: 'Publicado',
  };
  assert.equal(deriveFlow(publishedTournament), 'published');

  const sellerView = toSellerTournament(publishedTournament);
  assert.equal(sellerView.slug, 'torneo-1');
  assert.equal(sellerView.status, 'Publicado');
});
