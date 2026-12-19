/** Datos tal como los entrega la base (mismos nombres que sus columnas). */

/** Organizador con sesión en el panel (get_my_profile). */
export interface Organizer {
  id: string;
  email: string;
  full_name: string | null;
}

export interface Tournament {
  id: number;
  owner_id: string;
  slug: string;
  name: string;
  date: string;
  end_date: string | null;
  modality: 'Presencial' | 'Online' | 'Híbrido';
  venue: string | null;
  system: 'Suizo' | 'Arena' | 'Round Robin' | 'Eliminación';
  rounds: number;
  time_control: string;
  prize_mxn: number;
  rules: string | null;
  organizer: string | null;
  /** Publicado sigue siéndolo con la venta en pausa (sale_paused). Archivado se puede recuperar. */
  status: 'Borrador' | 'Publicado' | 'Finalizado' | 'Archivado';
  sale_paused: boolean;
  /** Primera publicación: desde entonces el enlace no cambia. */
  published_at: string | null;
  registration_close_at: string;
  /** Cobro en línea: los boletos sin pagar apartan el lugar 30 min. */
  online_payment: boolean;
  created_at: string;
  updated_at: string;
  categories?: TournamentCategory[];
}

export interface TournamentCategory {
  id: number;
  tournament_id: number;
  name: string;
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
  category?: TournamentCategory;
}

/** Lo que se guarda de un torneo. El enlace y el estado los pone la base. */
export type TournamentInput = Pick<
  Tournament,
  | 'name'
  | 'date'
  | 'end_date'
  | 'registration_close_at'
  | 'modality'
  | 'venue'
  | 'system'
  | 'rounds'
  | 'time_control'
  | 'prize_mxn'
  | 'rules'
  | 'organizer'
>;

/** Categoría que se guarda; sin `id` es nueva. */
export type CategoryInput = Pick<
  TournamentCategory,
  'name' | 'age_filter' | 'min_age' | 'max_age' | 'price_mxn' | 'spots_total'
> & { id?: number };

export interface RegistrationInput {
  tournament_id: number;
  category_id: number;
  full_name: string;
  phone: string;
  date_of_birth: string;
  curp: string;
  club?: string;
  city?: string;
}

/* ------------------------------- la app ---------------------------------- */

export type TournamentFlowState = 'idle' | 'draft' | 'published';

export type DashboardSection = 'torneos' | 'administracion' | 'asistencia' | 'configuracion';

type QRValidationStatus =
  | 'idle'
  | 'valid'
  | 'already_used'
  | 'capacity_exhausted'
  | 'unpaid'
  | 'expired'
  | 'refunded'
  | 'not_found'
  | 'invalid_format'
  | 'error';

export type CameraPermissionState = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface QRValidationResult {
  status: QRValidationStatus;
  title: string;
  message: string;
  scannedRaw: string;
  timestamp: string;
  registration?: Registration;
  category?: TournamentCategory;
}

export interface RegistrationFilterState {
  search: string;
  paymentStatus: 'all' | Registration['payment_status'];
  attendanceStatus: 'all' | Registration['attendance_status'];
  categoryId: 'all' | number;
}

export interface RegistrationKpis {
  total: number;
  paid: number;
  pending: number;
  present: number;
  absent: number;
  totalRevenueMxn: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  type: 'success' | 'error';
}
