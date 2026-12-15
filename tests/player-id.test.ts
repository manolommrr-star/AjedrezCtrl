import assert from 'node:assert/strict';
import test from 'node:test';
import {
  birthDateFromCurp,
  checkCurp,
  formatPhone,
  isValidPhone,
  normalizeCurp,
  phoneDigits,
} from '../src/features/registrations/lib/player-id';

// Fictitious CURPs with correct check digits.
const CURP_1900S = 'TOAA950714MDFRNN03'; // born 1995-07-14 (digit differentiator)
const CURP_2000S = 'CAHI110405HDFSRVA6'; // born 2011-04-05 (letter differentiator)

test('normalizeCurp uppercases, strips separators and caps at 18 chars', () => {
  assert.equal(normalizeCurp(' toaa-9507 14mdfrnn03xyz'), CURP_1900S);
});

test('checkCurp accepts valid CURPs and derives the birth date', () => {
  assert.deepEqual(checkCurp(CURP_1900S), { ok: true, curp: CURP_1900S, birthDate: '1995-07-14' });
  assert.deepEqual(checkCurp(CURP_2000S.toLowerCase()), {
    ok: true,
    curp: CURP_2000S,
    birthDate: '2011-04-05',
  });
});

test('checkCurp reports why a CURP is rejected', () => {
  assert.deepEqual(checkCurp('TOAA9507'), { ok: false, reason: 'incomplete' });
  assert.deepEqual(checkCurp('TOAA950714MZZRNN03'), { ok: false, reason: 'format' }); // bad state
  assert.deepEqual(checkCurp('TOAA951314MDFRNN03'), { ok: false, reason: 'format' }); // month 13
  assert.deepEqual(checkCurp('TOAA950714MDFRNN04'), { ok: false, reason: 'check_digit' });
});

test('birthDateFromCurp rejects impossible dates', () => {
  assert.equal(birthDateFromCurp('TOAA950231MDFRNN0'), null); // 31 feb
});

test('phone helpers keep 10 Mexican digits and format them', () => {
  assert.equal(phoneDigits('+52 55 1234 5678'), '5512345678');
  assert.equal(formatPhone('5512345678'), '55 1234 5678');
  assert.equal(formatPhone('55123'), '55 123');
  assert.equal(isValidPhone('55 1234 567'), false);
  assert.equal(isValidPhone('(55) 1234-5678'), true);
});
