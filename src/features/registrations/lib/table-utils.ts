import type {
  Registration,
  RegistrationFilterState,
  RegistrationKpis,
} from "@/core/types/supabase";

export const DEFAULT_REGISTRATION_FILTERS: RegistrationFilterState = {
  search: '',
  paymentStatus: 'all',
  attendanceStatus: 'all',
  categoryId: 'all',
};

/**
 * Calculates age in completed years given a date of birth string (YYYY-MM-DD or ISO).
 */
export function calculateAge(
  dateOfBirth: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!dateOfBirth) return null;
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  let age = referenceDate.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = referenceDate.getUTCMonth() - dob.getUTCMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && referenceDate.getUTCDate() < dob.getUTCDate())
  ) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

/** Boleto vigente: ocupa lugar y puede entrar (ni retirado ni reembolsado). */
export function isActiveRegistration(
  r: Pick<Registration, 'attendance_status' | 'payment_status'>
): boolean {
  return r.attendance_status !== 'Retirado' && r.payment_status !== 'Reembolsado';
}

/** La edad cumplida el día del torneo entra en los límites de la categoría. */
export function ageFitsCategory(
  age: number,
  category: { min_age?: number | null; max_age?: number | null }
): boolean {
  if (category.max_age != null && age > category.max_age) return false;
  if (category.min_age != null && age < category.min_age) return false;
  return true;
}

/**
 * Filters registrations by search, payment, attendance and category.
 */
export function filterRegistrations(
  registrations: Registration[],
  filters: RegistrationFilterState
): Registration[] {
  const q = filters.search.trim().toLowerCase();

  return registrations.filter((r) => {
    if (q) {
      const code = (r.ticket_code ?? '').toLowerCase();
      const qCode = q.replace(/[^a-z0-9]/g, '');
      const matchesSearch =
        r.full_name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.phone ?? '').toLowerCase().includes(q) ||
        (r.club ?? '').toLowerCase().includes(q) ||
        (r.curp ?? '').toLowerCase().includes(q) ||
        (r.city ?? '').toLowerCase().includes(q) ||
        String(r.id) === q ||
        (qCode.length >= 4 && code.includes(qCode));
      if (!matchesSearch) return false;
    }

    if (
      filters.paymentStatus !== 'all' &&
      r.payment_status !== filters.paymentStatus
    ) {
      return false;
    }

    if (
      filters.attendanceStatus !== 'all' &&
      r.attendance_status !== filters.attendanceStatus
    ) {
      return false;
    }

    if (
      filters.categoryId !== 'all' &&
      r.category_id !== filters.categoryId
    ) {
      return false;
    }

    return true;
  });
}

/** Ordena por nombre o por fecha de compra, sin tocar la lista original. */
export function sortRegistrations(
  registrations: Registration[],
  field: 'full_name' | 'registered_at',
  direction: 'asc' | 'desc'
): Registration[] {
  const sign = direction === 'asc' ? 1 : -1;
  return [...registrations].sort(
    (a, b) =>
      sign *
      (field === 'full_name'
        ? a.full_name.localeCompare(b.full_name, 'es')
        : Date.parse(a.registered_at) - Date.parse(b.registered_at))
  );
}

/**
 * Computes summary KPIs for a set of registrations.
 */
export function computeRegistrationKpis(
  registrations: Registration[]
): RegistrationKpis {
  let paid = 0;
  let pending = 0;
  let present = 0;
  let absent = 0;
  let totalRevenueMxn = 0;

  for (const r of registrations) {
    if (r.payment_status === 'Pagado') {
      paid += 1;
      totalRevenueMxn += Number(r.payment_amount ?? 0);
    } else if (r.payment_status === 'Pendiente') {
      pending += 1;
    }

    if (r.attendance_status === 'Presente') {
      present += 1;
    } else if (r.attendance_status === 'Ausente') {
      absent += 1;
    }
  }

  return {
    total: registrations.length,
    paid,
    pending,
    present,
    absent,
    totalRevenueMxn,
  };
}
