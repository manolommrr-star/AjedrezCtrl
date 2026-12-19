import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { buildExportFile } from '../src/features/registrations/lib/export-files';
import {
  buildExportFilename,
  generateStandardCsv,
  generateTournamentExcelBuffer,
} from '../src/features/registrations/lib/export-utils';
import { registration, tournament } from './support/fixtures';

const players = [
  registration({ payment_reference: 'REF-1', attendance_status: 'Presente', checked_in_at: '2026-12-08T15:00:00Z' }),
  registration({ id: 2, full_name: 'Elena Torres', email: 'elena@test.com', payment_status: 'Pendiente' }),
];

test('el nombre del archivo lleva la fecha y no repite guiones', () => {
  const at = new Date('2026-12-08T18:00:00Z');
  assert.equal(buildExportFilename('Abierto CDMX 2026', 'xlsx', at), 'abierto-cdmx-2026-2026-12-08.xlsx');
  assert.equal(buildExportFilename('¡Niños & Niñas!', 'xml', at), 'ninos-ninas-2026-12-08.xml');
});

test('el Excel trae las cuatro hojas con los jugadores y los totales correctos', () => {
  const book = XLSX.read(generateTournamentExcelBuffer(tournament(), players), { type: 'array' });
  assert.deepEqual(book.SheetNames, ['Participantes', 'Resumen', 'Categorias', 'Asistencia']);

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(book.Sheets.Participantes);
  assert.deepEqual(rows.map((r) => r.Nombre), ['Mateo Silva', 'Elena Torres']);

  const summary = new Map(
    XLSX.utils.sheet_to_json<{ Métrica: string; Valor: unknown }>(book.Sheets.Resumen).map((r) => [r.Métrica, r.Valor])
  );
  assert.equal(summary.get('Pagados'), 1);
  assert.equal(summary.get('Ingresos pagados (MXN)'), 450);
});

test('el CSV abre bien en Excel: acentos, comas y una fila por jugador', () => {
  const csv = generateStandardCsv([registration({ full_name: 'Núñez, Ana' })]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('K7QFM-2XA9P,"Núñez, Ana",mateo@test.com'));
  assert.equal(csv.split('\r\n').length, 2);
});

test('Swiss Manager dice qué dato falta en vez de exportar a medias', async () => {
  await assert.rejects(buildExportFile('xml', tournament({ organizer: null }), players), /organizador/);
  const file = await buildExportFile('xml', tournament({ organizer: 'Club Local' }), players);
  assert.match(await file.text(), /Lastname="Torres"/);
});
