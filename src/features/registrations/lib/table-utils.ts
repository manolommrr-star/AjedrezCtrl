import type {
  AgeFilterGroup,
  Registration,
  RegistrationFilterState,
  RegistrationKpis,
  RegistrationSortField,
  SortDirection,
} from "@/core/types/supabase";

export const DEFAULT_REGISTRATION_FILTERS: RegistrationFilterState = {
  search: '',
  paymentStatus: 'all',
  attendanceStatus: 'all',
  ageGroup: 'all',
  categoryId: 'all',
  dateFrom: '',
  dateTo: '',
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
 * Evaluates whether a registration's date_of_birth matches the selected age bucket.
 */
export function matchesAgeGroup(
  dateOfBirth: string | null | undefined,
  ageGroup: AgeFilterGroup,
  referenceDate: Date = new Date()
): boolean {
  if (ageGroup === 'all') return true;
  const age = calculateAge(dateOfBirth, referenceDate);
  if (age === null) return false;

  switch (ageGroup) {
    case 'sub12':
      return age <= 12;
    case 'sub18':
      return age <= 18;
    case 'adult':
      return age >= 18 && age < 50;
    case 'senior':
      return age >= 50;
    default:
      return true;
  }
}

/**
 * Filters registrations across search, payment, attendance, age, category, and date range.
 */
export function filterRegistrations(
  registrations: Registration[],
  filters: RegistrationFilterState,
  referenceDate: Date = new Date()
): Registration[] {
  const q = filters.search.trim().toLowerCase();
  const fromTime = filters.dateFrom
    ? new Date(`${filters.dateFrom}T00:00:00.000Z`).getTime()
    : null;
  const toTime = filters.dateTo
    ? new Date(`${filters.dateTo}T23:59:59.999Z`).getTime()
    : null;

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

    if (!matchesAgeGroup(r.date_of_birth, filters.ageGroup, referenceDate)) {
      return false;
    }

    if (fromTime !== null || toTime !== null) {
      const regTime = new Date(r.registered_at).getTime();
      if (Number.isNaN(regTime)) return false;
      if (fromTime !== null && regTime < fromTime) return false;
      if (toTime !== null && regTime > toTime) return false;
    }

    return true;
  });
}

/**
 * Sorts registrations immutably by the given field and direction.
 */
export function sortRegistrations(
  registrations: Registration[],
  field: RegistrationSortField,
  direction: SortDirection
): Registration[] {
  const multiplier = direction === 'asc' ? 1 : -1;
  return [...registrations].sort((a, b) => {
    let cmp = 0;
    switch (field) {
      case 'full_name':
        cmp = a.full_name.localeCompare(b.full_name, 'es');
        break;
      case 'payment_status':
        cmp = a.payment_status.localeCompare(b.payment_status, 'es');
        break;
      case 'attendance_status':
        cmp = a.attendance_status.localeCompare(b.attendance_status, 'es');
        break;
      case 'date_of_birth':
        cmp = (a.date_of_birth ?? '').localeCompare(b.date_of_birth ?? '');
        break;
      case 'registered_at':
      default:
        cmp =
          new Date(a.registered_at).getTime() -
          new Date(b.registered_at).getTime();
        break;
    }
    return cmp * multiplier;
  });
}

/**
 * Slices items for the current page (1-indexed).
 */
export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number
): {
  items: T[];
  currentPage: number;
  totalPages: number;
  totalItems: number;
} {
  const safePageSize = Math.max(1, pageSize);
  const totalItems = items.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / safePageSize));
  const currentPage = Math.min(Math.max(1, page), totalPages);
  const start = (currentPage - 1) * safePageSize;
  return {
    items: items.slice(start, start + safePageSize),
    currentPage,
    totalPages,
    totalItems,
  };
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
