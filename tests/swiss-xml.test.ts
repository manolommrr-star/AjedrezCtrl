import assert from 'node:assert/strict';
import test from 'node:test';
import { generateSwissManagerXml, validateForSwissManager } from '../src/features/tournaments/utils/export-torneo-xml';
import { registration, tournament } from './support/fixtures';

test('los jugadores salen por orden alfabético, con su categoría y fecha de nacimiento', () => {
  const xml = generateSwissManagerXml(tournament(), [
    registration({ id: 1, full_name: 'Mateo Silva' }),
    registration({ id: 2, full_name: 'Elena Torres' }),
  ]);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(
    xml.includes(
      '<Player PlayerUniqueId="1" Lastname="Torres" Firstname="Elena" Federation="MEX" Birthday="20040210" FIDEId="" Group="Libre" Club="Club Norte"/>'
    )
  );
  assert.ok(xml.includes('<Player PlayerUniqueId="2" Lastname="Silva" Firstname="Mateo"'));
  assert.ok(xml.endsWith('</Players>'));
});

test('quien se retiró o recibió su dinero no entra a los pareos', () => {
  const xml = generateSwissManagerXml(tournament(), [
    registration({ full_name: 'Ana Retirada', attendance_status: 'Retirado' }),
    registration({ full_name: 'Luis Devuelto', payment_status: 'Reembolsado' }),
  ]);
  assert.ok(xml.includes('<Players/>'));
});

test('los caracteres especiales no rompen el XML', () => {
  const xml = generateSwissManagerXml(tournament(), [registration({ full_name: "Jean D'Arc & <Pawns>" })]);
  assert.ok(xml.includes('Lastname="&lt;Pawns&gt;"'));
  assert.ok(xml.includes('Firstname="Jean D&apos;Arc &amp;"'));
});

test('sin categoría conocida usa General y respeta la federación', () => {
  const xml = generateSwissManagerXml(tournament({ categories: [] }), [registration()], { federation: 'ARG' });
  assert.ok(xml.includes('Federation="ARG"'));
  assert.ok(xml.includes('Group="General"'));
});

test('avisa qué falta del torneo antes de exportar', () => {
  assert.deepEqual(validateForSwissManager(tournament({ venue: ' ' })), {
    ok: false,
    missing: ['organizador del torneo', 'sede del torneo'],
  });
  assert.deepEqual(validateForSwissManager(tournament({ organizer: 'Club Ajedrez Local' })), { ok: true });
});
