import assert from 'node:assert/strict';
import test from 'node:test';
import {
  birthDateFromCurp,
  checkCurp,
  checkNameMatchesCurp,
  curpFitsCategory,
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

test('the player name must share its initials with the CURP', () => {
  const cases: [string, string, ReturnType<typeof checkNameMatchesCurp>][] = [
    ['Ana Torres Alba', 'TOAA', 'match'],
    ['torres alba ana', 'TOAA', 'match'],
    ['Ana Sofía Torres Alba', 'TOAA', 'match'],
    ['Ana Torres', 'TOAA', 'missing_surname'],
    ['Luis Torres Alba', 'TOAA', 'mismatch'],
    ['Ana Pérez Alba', 'TOAA', 'mismatch'],
    ['Ana', 'TOAA', 'mismatch'],
    ['', 'TOAA', 'mismatch'],
    // José y María: cuenta el segundo nombre, salvo que no haya otro.
    ['José Luis Pérez Gómez', 'PEGL', 'match'],
    ['Ma. del Carmen Ruiz Soto', 'RUSC', 'match'],
    ['María Ruiz Soto', 'RUSM', 'match'],
    // Ñ, acentos, guiones y partículas.
    ['Íñigo Ñáñez Ortíz', 'XAOI', 'match'],
    ['Óscar de la Cruz Ibáñez', 'CUIO', 'match'],
    ["Liam O'Connor-Díaz", 'OODL', 'match'],
    ['Pedro Ponce de León Arce', 'POAP', 'match'],
    // Un solo apellido: la CURP pone X.
    ['Liam Smith', 'SIXL', 'match'],
  ];
  for (const [name, curp, expected] of cases) assert.equal(checkNameMatchesCurp(name, curp), expected, `${name} / ${curp}`);
});

test('a women category only rejects CURPs registered as H', () => {
  const women = { age_filter: 'Femenil' };
  assert.equal(curpFitsCategory(CURP_1900S, women), true);
  assert.equal(curpFitsCategory(CURP_2000S, women), false);
  assert.equal(curpFitsCategory('CAHI110405XDFSRVA6', women), true);
  for (const age_filter of ['Libre', 'Mixta', 'Sub-16']) assert.equal(curpFitsCategory(CURP_2000S, { age_filter }), true);
});
