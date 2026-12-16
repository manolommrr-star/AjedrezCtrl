import assert from 'node:assert/strict';
import test from 'node:test';
import { scannerResultFromDb } from '../src/features/qr-checkin/services/checkin-links';
import { ageFitsCategory, isActiveRegistration } from '../src/features/registrations/lib/table-utils';

test('refunded and withdrawn tickets are not active', () => {
  assert.equal(isActiveRegistration({ attendance_status: 'Pendiente', payment_status: 'Pagado' }), true);
  assert.equal(isActiveRegistration({ attendance_status: 'Ausente', payment_status: 'Exento' }), true);
  assert.equal(isActiveRegistration({ attendance_status: 'Pendiente', payment_status: 'Reembolsado' }), false);
  assert.equal(isActiveRegistration({ attendance_status: 'Retirado', payment_status: 'Pagado' }), false);
});

test('ageFitsCategory includes both limits and ignores missing ones', () => {
  assert.equal(ageFitsCategory(16, { max_age: 16 }), true);
  assert.equal(ageFitsCategory(17, { max_age: 16 }), false);
  assert.equal(ageFitsCategory(50, { min_age: 50, max_age: null }), true);
  assert.equal(ageFitsCategory(49, { min_age: 50 }), false);
  assert.equal(ageFitsCategory(70, {}), true);
});

test('the scanner rejects a refunded ticket', () => {
  const res = scannerResultFromDb('X', {
    status: 'refunded',
    registration: { id: 1, full_name: 'Ana', category: 'Libre', payment_status: 'Reembolsado', payment_amount: 450, checked_in_at: null },
  });
  assert.equal(res.status, 'refunded');
  assert.equal(res.registration?.full_name, 'Ana');
});
