import assert from 'node:assert/strict';
import test from 'node:test';
import {
  formatTicketCode,
  normalizeTicketCode,
  ticketQrPayload,
} from '../src/features/qr-checkin/lib/qr-validation';

test('normalizeTicketCode accepts the secret code with any casing, dashes or spaces', () => {
  assert.equal(normalizeTicketCode('K7QFM2XA9P'), 'K7QFM2XA9P');
  assert.equal(normalizeTicketCode('k7qfm-2xa9p'), 'K7QFM2XA9P');
  assert.equal(normalizeTicketCode(' K7QF M2XA 9P '), 'K7QFM2XA9P');
});

test('normalizeTicketCode rejects guessable or malformed codes', () => {
  assert.equal(normalizeTicketCode('AJZ-1-42'), null);
  assert.equal(normalizeTicketCode('42'), null);
  assert.equal(normalizeTicketCode('ana@ajedrez.mx'), null);
  assert.equal(normalizeTicketCode('{"registrationId":42,"tournamentId":1}'), null);
  // 0, 1, O e I no existen en el alfabeto (se confunden al leerlos)
  assert.equal(normalizeTicketCode('K7QFM2XA0P'), null);
  assert.equal(normalizeTicketCode('K7QFM2XA9'), null);
  assert.equal(normalizeTicketCode(''), null);
  assert.equal(normalizeTicketCode(undefined), null);
});

test('formatTicketCode groups the code and the QR carries only the code', () => {
  assert.equal(formatTicketCode('K7QFM2XA9P'), 'K7QFM-2XA9P');
  assert.equal(ticketQrPayload({ ticket_code: 'K7QFM2XA9P' }), 'K7QFM-2XA9P');
  assert.equal(normalizeTicketCode(ticketQrPayload({ ticket_code: 'K7QFM2XA9P' })), 'K7QFM2XA9P');
});
