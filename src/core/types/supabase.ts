export interface AuthUser {
  id: string;
  email: string;
  email_confirmed_at: string | null;
  phone: string | null;
  phone_confirmed_at: string | null;
  last_sign_in_at: string | null;
  raw_app_meta_data: Record<string, unknown>;
  raw_user_meta_data: Record<string, unknown>;
  is_super_admin: boolean;
  created_at: string;
  updated_at: string;
  is_active: boolean;
  role: 'user' | 'organizer' | 'admin';
}

export interface Profile {
  id: string;
  username: string | null;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  phone: string | null;
  date_of_birth: string | null;
  country: string | null;
  city: string | null;
  language: string;
  timezone: string;
  email_notifications: boolean;
  push_notifications: boolean;
  is_active: boolean;
  is_verified: boolean;
  verification_token: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface UserWithAuth extends Profile {
  email: string;
  email_confirmed_at: string | null;
  role: 'user' | 'organizer' | 'admin';
}

export interface Tournament {
  id: number;
  owner_id: string;
  slug: string;
  name: string;
  description: string | null;
  date: string;
  modality: 'Presencial' | 'Online' | 'Híbrido';
  venue: string | null;
  system: 'Suizo' | 'Arena' | 'Round Robin' | 'Eliminación';
  rounds: number;
  time_control: string;
  prize_mxn: number;
  rules: string | null;
  /** Cobro en línea: los boletos sin pagar apartan el lugar 30 min. */
  online_payment?: boolean;
  status: 'Borrador' | 'Publicado' | 'En curso' | 'Finalizado' | 'Cancelado';
  registration_open_at: string | null;
  registration_close_at: string | null;
  max_participants: number | null;
  require_approval: boolean;
  organizer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  prize_money?: number | null;
  fide_event_id?: string | null;
  created_at: string;
  updated_at: string;

  // Optional joined categories
  categories?: TournamentCategory[];

  // CamelCase aliases for backward compatibility
  ownerId: string;
  timeControl: string;
  prize: string;
  prizeMoney?: number | null;
  fideEventId?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  registrationOpenAt: string | null;
  registrationCloseAt: string | null;
  maxParticipants: number | null;
  requireApproval: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentCategory {
  id: number;
  tournament_id: number;
  name: string;
  description: string | null;
  age_filter:
    | 'Libre'
    | 'Sub-8'
    | 'Sub-10'
    | 'Sub-12'
    | 'Sub-14'
    | 'Sub-16'
    | 'Sub-18'
    | 'Sub-20'
    | 'Veterano'
    | 'Femenil'
    | 'Mixta'
    | 'Personalizado';
  min_age: number | null;
  max_age: number | null;
  price_mxn: number;
  spots_total: number;
  spots_taken: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;

  // CamelCase aliases for backward compatibility
  tournamentId: number;
  ageFilter: TournamentCategory['age_filter'];
  minAge: number | null;
  maxAge: number | null;
  priceMxn: number;
  spotsTotal: number;
  spotsTaken: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Registration {
  id: number;
  tournament_id: number;
  category_id: number;
  user_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  date_of_birth: string | null;
  club: string | null;
  curp?: string | null;
  city?: string | null;
  payment_status: 'Pendiente' | 'Pagado' | 'Reembolsado' | 'Exento';
  /** Código secreto del boleto (va en el QR). Lo genera la base. */
  ticket_code: string;
  /** Pago en línea: el lugar se aparta hasta esta hora si no se paga. */
  hold_expires_at?: string | null;
  payment_reference: string | null;
  payment_amount: number | null;
  paid_at: string | null;
  attendance_status: 'Pendiente' | 'Presente' | 'Ausente' | 'Retirado';
  checked_in_at: string | null;
  registered_at: string;
  updated_at: string;

  // Optional joined relations
  category?: TournamentCategory;
  tournament?: Tournament;

  // CamelCase aliases for backward compatibility
  tournamentId: number;
  categoryId: number;
  userId: string;
  fullName: string;
  dateOfBirth: string | null;
  paymentStatus: Registration['payment_status'];
  paymentReference: string | null;
  paymentAmount: number | null;
  paidAt: string | null;
  attendanceStatus: Registration['attendance_status'];
  checkedInAt: string | null;
  registeredAt: string;
  updatedAt: string;
}

export interface RegistrationWithCategory extends Registration {
  category: TournamentCategory;
  tournament: Tournament;
}

export interface CreateTournamentInput {
  name: string;
  description?: string;
  date: string;
  modality: 'Presencial' | 'Online' | 'Híbrido';
  venue?: string;
  system: 'Suizo' | 'Arena' | 'Round Robin' | 'Eliminación';
  rounds: number;
  time_control: string;
  prize_mxn?: number;
  rules?: string;
  registration_open_at?: string;
  registration_close_at?: string;
  max_participants?: number;
  require_approval?: boolean;
  organizer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  prize_money?: number | null;
  fide_event_id?: string | null;
  initialStatus?: 'Borrador' | 'Publicado';
  categories?: Array<{
    name: string;
    description?: string;
    age_filter: string;
    min_age?: number;
    max_age?: number;
    price_mxn: number;
    spots_total: number;
  }>;
}

export interface UpdateTournamentInput {
  name?: string;
  description?: string | null;
  date?: string;
  modality?: Tournament['modality'];
  venue?: string | null;
  system?: Tournament['system'];
  rounds?: number;
  time_control?: string;
  prize_mxn?: number;
  rules?: string | null;
  status?: Tournament['status'];
  registration_open_at?: string | null;
  registration_close_at?: string | null;
  max_participants?: number | null;
  require_approval?: boolean;
  organizer?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  prize_money?: number | null;
  fide_event_id?: string | null;
}

export interface CreateCategoryInput {
  tournament_id: number;
  name: string;
  description?: string;
  age_filter: TournamentCategory['age_filter'];
  min_age?: number;
  max_age?: number;
  price_mxn: number;
  spots_total: number;
}

export interface CreateRegistrationInput {
  tournament_id: number;
  category_id: number;
  full_name: string;
  email: string;
  phone?: string;
  date_of_birth?: string;
  club?: string;
  curp?: string;
  city?: string;
}

export type GameResult = '1-0' | '0-1' | '1/2-1/2' | '*';

export interface TournamentGame {
  id: number;
  round_id: number;
  white_id: number | null;
  black_id: number | null;
  result: GameResult | null;
  created_at: string;
  updated_at: string;
  roundId: number;
  whiteId: number | null;
  blackId: number | null;
}

export interface TournamentRound {
  id: number;
  tournament_id: number;
  number: number;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
  updated_at: string;
  tournamentId: number;
  startTime: string | null;
  endTime: string | null;
  games?: TournamentGame[];
}

export interface CreateRoundInput {
  tournament_id: number;
  number?: number;
  start_time?: string | null;
  end_time?: string | null;
}

export interface GameInput {
  white_id: number | null;
  black_id: number | null;
  result?: GameResult | null;
}

export interface AuthState {
  user: UserWithAuth | null;
  loading: boolean;
  isAuthenticated: boolean;
}

export interface SignUpData {
  email: string;
  password: string;
  username?: string;
  full_name?: string;
}

export interface SignInData {
  email: string;
  password: string;
}

// ============================================================================
// LINEAR FLOW, QR SCANNER, TABLE & EXPORT TYPES
// ============================================================================

export type TournamentFlowState = 'idle' | 'draft' | 'published';

export type DashboardSection = 'torneos' | 'administracion' | 'asistencia' | 'configuracion';

export type QRValidationStatus =
  | 'idle'
  | 'valid'
  | 'already_used'
  | 'capacity_exhausted'
  | 'unpaid'
  | 'expired'
  | 'not_found'
  | 'invalid_format'
  | 'error';

export type CameraPermissionState =
  | 'prompt'
  | 'granted'
  | 'denied'
  | 'unsupported';

export interface QRTicketPayload {
  registrationId: number;
  tournamentId: number;
  categoryId?: number;
  code: string;
  email?: string;
  fullName?: string;
}

export interface QRValidationResult {
  status: QRValidationStatus;
  title: string;
  message: string;
  scannedRaw: string;
  timestamp: string;
  registration?: Registration;
  category?: TournamentCategory;
}

export type AgeFilterGroup = 'all' | 'sub12' | 'sub18' | 'adult' | 'senior';

export interface RegistrationFilterState {
  search: string;
  paymentStatus: 'all' | Registration['payment_status'];
  attendanceStatus: 'all' | Registration['attendance_status'];
  ageGroup: AgeFilterGroup;
  categoryId: 'all' | number;
  dateFrom: string;
  dateTo: string;
}

export type SortDirection = 'asc' | 'desc';

export type RegistrationSortField =
  | 'full_name'
  | 'registered_at'
  | 'payment_status'
  | 'attendance_status'
  | 'date_of_birth';

export type ExportFormat = 'xlsx' | 'swiss_csv' | 'csv';

export interface RegistrationKpis {
  total: number;
  paid: number;
  pending: number;
  present: number;
  absent: number;
  totalRevenueMxn: number;
}

export interface SystemNotification {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info' | 'warning';
  createdAt: number;
}

// ============================================================================
// COMPATIBILITY TYPES - For backward compatibility with existing components
// ============================================================================

export interface SellerUser {
  id: string;
  name: string;
  initials: string;
  email: string;
  flair: string;
  verified: boolean;
  mpConnected: boolean;
  avatarColor?: string;
  monthlyRevenueMxn: number;
}

export type TournamentStatus =
  | 'Borrador'
  | 'Publicado'
  | 'En curso'
  | 'Finalizado'
  | 'Cancelado';

export type AgeFilterPreset =
  | 'Libre'
  | 'Sub-20'
  | 'Sub-18'
  | 'Sub-16'
  | 'Sub-14'
  | 'Sub-12'
  | 'Sub-10'
  | 'Senior +50'
  | 'Personalizado';

export interface SellerTournamentCategory {
  id: string;
  name: string;
  description: string;
  ageFilter: AgeFilterPreset;
  minAge?: number;
  maxAge?: number;
  priceMxn: number;
  spotsTotal: number;
  spotsTaken: number;
}

export interface SellerTournament {
  id: number;
  ownerId: string;
  slug: string;
  name: string;
  date: string;
  registrationDeadline?: string;
  modality: string;
  venue?: string;
  system?: string;
  rounds?: number;
  timeControl?: string;
  prize: string;
  rules?: string;
  status: TournamentStatus;
  categories: SellerTournamentCategory[];
}

export type AttendanceStatus = 'Presente' | 'Pendiente' | 'Ausente';
export type PaymentStatus = 'Pagado' | 'Pendiente';

export interface Participant {
  id: number;
  ownerId: string;
  initials: string;
  avatarColor?: string;
  name: string;
  email: string;
  curp?: string;
  birthDate?: string;
  tournament: string;
  paymentStatus: PaymentStatus;
  status: AttendanceStatus;
  registeredAt: string;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: 'success' | 'error';
}

// ============================================================================
// ADAPTER FUNCTIONS - Convert between new and old types
// ============================================================================

export function toSellerTournament(t: Tournament): SellerTournament {
  return {
    id: t.id,
    ownerId: t.owner_id,
    slug: t.slug,
    name: t.name,
    date: t.date,
    registrationDeadline: t.registration_close_at || undefined,
    modality: t.modality,
    venue: t.venue || undefined,
    system: t.system,
    rounds: t.rounds,
    timeControl: t.time_control,
    prize: t.prize || `$ ${t.prize_mxn.toLocaleString('es-MX')} MXN`,
    rules: t.rules || undefined,
    status: t.status as TournamentStatus,
    categories: (t.categories || []).map(toSellerCategory),
  };
}

export function toSellerCategory(
  c: TournamentCategory
): SellerTournamentCategory {
  return {
    id: String(c.id),
    name: c.name,
    description: c.description || '',
    ageFilter: c.ageFilter as AgeFilterPreset,
    minAge: c.minAge || undefined,
    maxAge: c.maxAge || undefined,
    priceMxn: c.priceMxn,
    spotsTotal: c.spotsTotal,
    spotsTaken: c.spotsTaken,
  };
}

export function toParticipant(r: Registration, index: number): Participant {
  const colors = ['#2A6B2E', '#4F46E5', '#0284C7', '#D97706', '#7C3AED'];
  return {
    id: r.id,
    ownerId: r.user_id,
    initials: r.full_name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2),
    avatarColor: colors[index % colors.length],
    name: r.full_name,
    email: r.email,
    curp: r.curp ?? undefined,
    birthDate: r.date_of_birth || undefined,
    tournament: r.tournament?.name || '',
    paymentStatus: r.payment_status as PaymentStatus,
    status: r.attendance_status as AttendanceStatus,
    registeredAt: r.registered_at
      ? `${new Date(r.registered_at).toLocaleTimeString('es-MX', {
          hour: '2-digit',
          minute: '2-digit',
        })} hs`
      : '—',
  };
}
