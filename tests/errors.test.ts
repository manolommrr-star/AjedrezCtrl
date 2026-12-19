import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { OFFLINE, RULES, SIGNED_OUT, authErrorMessage, errorMessage } from '../src/core/lib/errors';

const F = 'No se guardó.';

test('sin internet se dice igual en todos los navegadores', () => {
  for (const message of ['TypeError: Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
    assert.equal(errorMessage({ message }, F), OFFLINE);
    assert.equal(authErrorMessage({ message }), OFFLINE);
  }
});

test('las reglas de la base llegan tal cual; lo interno nunca se muestra', () => {
  assert.equal(errorMessage({ code: 'P0001', message: 'La venta está en pausa.' }, F), 'La venta está en pausa.');
  assert.equal(errorMessage({ code: '42703', message: 'column tournaments.x does not exist' }, F), F);
  assert.equal(errorMessage(null, F), F);
  assert.doesNotMatch(authErrorMessage({ message: 'Database error querying schema' }), /Database/);
});

test('distingue sesión terminada, falta de permiso y exceso de intentos', () => {
  assert.equal(errorMessage({ code: 'PGRST303', message: 'JWT expired' }, F), SIGNED_OUT);
  assert.match(errorMessage({ code: '42501', message: 'permission denied for table x' }, F), /permiso/);
  assert.match(errorMessage({ status: 429, message: 'x' }, F), /Espera/);
});

test('cada regla con mensaje propio existe en la base con ese nombre', () => {
  const sql = readdirSync('supabase/migrations')
    .map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8'))
    .join('\n');
  for (const name of Object.keys(RULES)) {
    assert.ok(sql.includes(name), `${name} no está en las migraciones`);
    assert.equal(
      errorMessage({ code: '23514', message: `new row violates check constraint "${name}"` }, F),
      RULES[name]
    );
  }
});
