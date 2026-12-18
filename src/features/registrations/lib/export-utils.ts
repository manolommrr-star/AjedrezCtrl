import * as XLSX from 'xlsx';
import { calculateAge, computeRegistrationKpis } from "@/features/registrations/lib/table-utils";
import { formatTicketCode } from "@/features/qr-checkin/lib/qr-validation";
import type {
  Registration,
  RegistrationFilterState,
  Tournament,
} from "@/core/types/supabase";

function sanitizeFileSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'torneo'
  );
}

/**
 * Generates an automatic filename with ISO date stamp (YYYY-MM-DD).
 */
export function buildExportFilename(
  baseName: string,
  extension: 'xlsx' | 'csv' | 'xml' | 'pdf',
  date: Date = new Date()
): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `${sanitizeFileSlug(baseName)}-${yyyy}-${mm}-${dd}.${extension}`;
}

export function escapeCsvCell(value: unknown, delimiter = ','): string {
  let str = String(value ?? '');
  // Excel y Sheets ejecutan como fórmula lo que empieza así: el apóstrofo lo deja como texto.
  if (typeof value === 'string' && /^[\s]*[=+\-@]|^[\t\r\n]/.test(str)) str = `'${str}`;
  if (
    str.includes(delimiter) ||
    str.includes('"') ||
    str.includes('\n') ||
    str.includes('\r')
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds a multi-sheet XLSX workbook containing Participantes, Resumen, Categorías, and Asistencia.
 */
export function buildTournamentWorkbook(
  tournament: Tournament | null,
  registrations: Registration[],
  filters?: RegistrationFilterState,
  exportedAt: Date = new Date()
): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const kpis = computeRegistrationKpis(registrations);

  // Sheet 1: Participantes
  const participantRows = registrations.map((r, index) => {
    const age = calculateAge(r.date_of_birth, exportedAt);
    return {
      '#': index + 1,
      Boleto: formatTicketCode(r.ticket_code),
      Nombre: r.full_name,
      Email: r.email,
      CURP: r.curp ?? '',
      Celular: r.phone ?? '',
      'Fecha Nacimiento': r.date_of_birth ?? '',
      Edad: age ?? '',
      Ciudad: r.city ?? '',
      Club: r.club ?? '',
      Categoría: r.category?.name ?? '',
      'Estado Pago': r.payment_status,
      'Monto MXN': Number(r.payment_amount ?? 0),
      'Referencia Pago': r.payment_reference ?? '',
      Asistencia: r.attendance_status,
      'Check-in': r.checked_in_at
        ? new Date(r.checked_in_at).toLocaleString('es-MX')
        : '',
      'Fecha Registro': r.registered_at
        ? new Date(r.registered_at).toLocaleString('es-MX')
        : '',
    };
  });

  const wsParticipants = XLSX.utils.json_to_sheet(
    participantRows.length > 0
      ? participantRows
      : [{ Mensaje: 'Sin participantes que coincidan con los filtros.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsParticipants, 'Participantes');

  // Sheet 2: Resumen
  const summaryRows = [
    { Métrica: 'Torneo', Valor: tournament?.name ?? 'Torneo activo' },
    { Métrica: 'Fecha torneo', Valor: tournament?.date ?? '—' },
    { Métrica: 'Sede', Valor: tournament?.venue ?? '—' },
    { Métrica: 'Modalidad', Valor: tournament?.modality ?? '—' },
    {
      Métrica: 'Sistema / Rondas',
      Valor: tournament
        ? `${tournament.system} (${tournament.rounds} rondas)`
        : '—',
    },
    { Métrica: 'Ritmo de juego', Valor: tournament?.time_control ?? '—' },
    { Métrica: 'Total inscritos (filtrados)', Valor: kpis.total },
    { Métrica: 'Pagados', Valor: kpis.paid },
    { Métrica: 'Pagos pendientes', Valor: kpis.pending },
    { Métrica: 'Asistentes confirmados', Valor: kpis.present },
    { Métrica: 'Ausentes', Valor: kpis.absent },
    { Métrica: 'Ingresos pagados (MXN)', Valor: kpis.totalRevenueMxn },
    {
      Métrica: 'Filtros activos',
      Valor: filters
        ? `Pago=${filters.paymentStatus}, Asistencia=${filters.attendanceStatus}, Edad=${filters.ageGroup}, Búsqueda="${filters.search}"`
        : 'Ninguno',
    },
    { Métrica: 'Fecha exportación', Valor: exportedAt.toISOString() },
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');

  // Sheet 3: Categorías
  const categories = tournament?.categories ?? [];
  const categoryRows = categories.map((c) => {
    const catRegs = registrations.filter((r) => r.category_id === c.id);
    const catPaid = catRegs.filter((r) => r.payment_status === 'Pagado').length;
    const catPresent = catRegs.filter(
      (r) => r.attendance_status === 'Presente'
    ).length;
    return {
      Categoría: c.name,
      'Filtro Edad': c.age_filter,
      'Precio MXN': c.price_mxn,
      'Cupos Totales': c.spots_total,
      'Cupos Ocupados': c.spots_taken,
      Disponibles: Math.max(0, c.spots_total - c.spots_taken),
      'Inscritos (filtrados)': catRegs.length,
      Pagados: catPaid,
      Presentes: catPresent,
    };
  });
  const wsCategories = XLSX.utils.json_to_sheet(
    categoryRows.length > 0
      ? categoryRows
      : [{ Mensaje: 'Sin categorías configuradas.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsCategories, 'Categorias');

  // Sheet 4: Control de Asistencia
  const attendanceRows = [...registrations]
    .sort((a, b) => a.attendance_status.localeCompare(b.attendance_status, 'es'))
    .map((r) => ({
      Boleto: formatTicketCode(r.ticket_code),
      Jugador: r.full_name,
      Categoría: r.category?.name ?? '',
      Asistencia: r.attendance_status,
      'Hora Check-in': r.checked_in_at
        ? new Date(r.checked_in_at).toLocaleString('es-MX')
        : 'Pendiente',
      Pago: r.payment_status,
    }));
  const wsAttendance = XLSX.utils.json_to_sheet(
    attendanceRows.length > 0
      ? attendanceRows
      : [{ Mensaje: 'Sin registros de asistencia.' }]
  );
  XLSX.utils.book_append_sheet(wb, wsAttendance, 'Asistencia');

  return wb;
}

/**
 * Generates an .xlsx binary buffer suitable for browser Blob download or tests.
 */
export function generateTournamentExcelBuffer(
  tournament: Tournament | null,
  registrations: Registration[],
  filters?: RegistrationFilterState,
  exportedAt: Date = new Date()
): Uint8Array {
  const wb = buildTournamentWorkbook(
    tournament,
    registrations,
    filters,
    exportedAt
  );
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
  return new Uint8Array(out);
}

/**
 * Generates a standard UTF-8 CSV for spreadsheets.
 */
export function generateStandardCsv(registrations: Registration[]): string {
  const headers = [
    'Boleto',
    'Nombre',
    'Email',
    'CURP',
    'Celular',
    'Fecha Nacimiento',
    'Ciudad',
    'Club',
    'Categoría',
    'Pago',
    'Monto MXN',
    'Asistencia',
    'Fecha Registro',
  ];

  const rows = registrations.map((r) => [
    formatTicketCode(r.ticket_code),
    r.full_name,
    r.email,
    r.curp ?? '',
    r.phone ?? '',
    r.date_of_birth ?? '',
    r.city ?? '',
    r.club ?? '',
    r.category?.name ?? '',
    r.payment_status,
    r.payment_amount ?? 0,
    r.attendance_status,
    r.registered_at,
  ]);

  const lines = [headers, ...rows].map((row) =>
    row.map((cell) => escapeCsvCell(cell, ',')).join(',')
  );

  return `\uFEFF${lines.join('\r\n')}`;
}
