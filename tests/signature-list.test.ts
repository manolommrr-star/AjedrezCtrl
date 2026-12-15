import assert from 'node:assert/strict';
import test from 'node:test';
import type { Registration, Tournament } from '../src/core/types/supabase';
import { buildSignatureListHtml } from '../src/features/registrations/lib/signature-list';

const tournament = {
  name: 'Torneo <Prueba>',
  date: '2027-01-23T16:00:00Z',
  venue: 'Casa de la Cultura',
  categories: [
    { id: 1, name: 'Libre' },
    { id: 2, name: 'Sub-16' },
  ],
} as unknown as Tournament;

const reg = (o: Partial<Registration>) =>
  ({
    id: 1,
    category_id: 1,
    full_name: 'Jugador',
    ticket_code: 'K7QFM2XA9P',
    payment_status: 'Pagado',
    payment_amount: 450,
    attendance_status: 'Pendiente',
    ...o,
  }) as Registration;

test('buildSignatureListHtml groups by category, escapes HTML and skips withdrawn players', () => {
  const html = buildSignatureListHtml(tournament, [
    reg({ id: 1, full_name: 'Zoe & Co', payment_status: 'Pendiente' }),
    reg({ id: 2, full_name: 'Ana', category_id: 2, ticket_code: 'ABCDE23456' }),
    reg({ id: 3, full_name: 'Retirada', category_id: 2, attendance_status: 'Retirado' }),
  ]);

  assert.ok(html.includes('Torneo &lt;Prueba&gt;'));
  assert.ok(html.includes('Zoe &amp; Co'));
  assert.ok(html.includes('K7QFM-2XA9P'));
  assert.ok(html.includes('Cobrar'));
  assert.ok(html.includes('Sub-16 <span>(1)</span>'));
  assert.ok(html.includes('2 jugadores'));
  assert.ok(!html.includes('Retirada'));
  assert.ok(html.indexOf('Libre') < html.indexOf('Sub-16'));
});
