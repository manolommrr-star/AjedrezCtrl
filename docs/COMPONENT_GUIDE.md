# Guía de Componentes y Hooks — AjedrezCtrl

Esta guía documenta los componentes, hooks, contextos y utilidades creados/rediseñados para el flujo lineal (`idle -> draft -> published`), escaneo QR y exportación de datos.

---

## 1. Componentes UI Minimalistas

### `MinimalistButton` (`src/components/ui/MinimalistButton.tsx`)
Botón reutilizable con soporte de variantes, tamaños, iconos y estado de carga accesible.

- **Variants**: `"primary" | "secondary" | "danger" | "outline"`
- **Sizes**: `"sm"` (`min-h-[36px]`), `"md"` (`min-h-[42px]`), `"lg"` (`min-h-[48px]`)
- **Props clave**: `loading?: boolean`, `fullWidth?: boolean`, `leftIcon?: ReactNode`, `rightIcon?: ReactNode`

```tsx
<MinimalistButton
  variant="primary"
  size="md"
  loading={isPublishing}
  leftIcon={<Share2 className="h-4 w-4" />}
  onClick={handlePublish}
>
  Publicar torneo
</MinimalistButton>
```

### `MinimalistCard` (`src/components/ui/MinimalistCard.tsx`)
Contenedor base para secciones y tarjetas del dashboard.

- **Variants**: `"default" | "elevated" | "subtle" | "accent" | "dark"`
- **Sizes**: `"sm" | "md" | "lg"`
- **Slots**: `title`, `subtitle`, `headerAction`, `footer`, `children`

---

## 2. Estado Global: `SystemContext` (`src/context/SystemContext.tsx`)

Provee `SystemProvider` y el hook `useSystem()`:
- **Autenticación**: `user`, `activeUser`, `authLoading`, `isAuthenticated`, `signOut`
- **Flujo lineal**: `activeTournament`, `flowState` (`"idle" | "draft" | "published"`), `isEditingTournament`, `activeNav`
- **Inscripciones y Realtime**: `registrations`, `registrationsLoading`, `pendingPaymentsCount`, suscripción a `postgres_changes` de Supabase para el torneo activo
- **Acciones**: `createActiveTournament`, `saveTournamentEdits`, `publishActiveTournament`, `unpublishActiveTournament`, `deleteActiveTournament`, `updateRegistrationItem`, `checkInByQRCode`
- **Notificaciones**: `toasts`, `notify`, `dismissNotification`

---

## 3. Hooks Reutilizables

### `UseTableHooks` (`src/hooks/UseTableHooks.tsx` + `src/lib/table-utils.ts`)
- `useTableFilters`: maneja `search`, `paymentStatus`, `attendanceStatus`, `ageGroup` (`sub12`, `sub18`, `adult`, `senior`), `categoryId`, `dateFrom`, `dateTo`.
- `useTableSort`: ordenamiento por `full_name`, `registered_at`, `payment_status`, `attendance_status`, `elo_rating`, `date_of_birth`.
- `usePagination`: paginación reactiva.
- `useRegistrationTable`: encadena filtros -> ordenamiento -> paginación y calcula KPIs (`total`, `paid`, `pending`, `present`, `absent`, `totalRevenueMxn`).

### `UseExportHooks` (`src/hooks/UseExportHooks.tsx` + `src/lib/export-utils.ts`)
- `exportToExcel(tournament, filteredRegistrations, filters)`: genera un archivo `.xlsx` con **4 hojas** (`Participantes`, `Resumen`, `Categorias`, `Asistencia`) usando `xlsx`.
- `exportToSwissManagerCsv(tournament, filteredRegistrations)`: genera un CSV delimitado por `;` con BOM UTF-8 compatible con **Swiss Manager** (`Nr;Name;FideId;Fed;Club;Rtg;BDay;Group;Paid;Attendance`) ordenado por Elo descendente.
- `buildExportFilename`: agrega automáticamente la fecha `YYYY-MM-DD` al nombre del archivo descargado.

### `UseQRScanner` (`src/hooks/UseQRScanner.tsx` + `src/lib/qr-validation.ts`)
- Solicita permiso automático de cámara (`navigator.mediaDevices.getUserMedia`) al montar cuando `autoStart = true`.
- Decodifica en tiempo real mediante `BarcodeDetector` (si está disponible) + `jsQR` sobre `<canvas>`.
- Previene lecturas duplicadas mediante debounce (`debounceMs = 1800`).
- Expone `submitManualCode(input)` como fallback manual para códigos `AJZ-<tournamentId>-<registrationId>`, JSON QR, ID numérico, email o nombre.

---

## 4. Componentes de Negocio y Flujo

- **`CameraScanner` (`src/components/qr/CameraScanner.tsx`)**: visor de cámara mobile-first, selector frontal/trasero, ingreso manual y tarjetas visuales para `✅ Válido`, `❌ YaUsado` y `❌ CupoAgotado`.
- **`RegistrationManagerPanel` (`src/components/dashboard/RegistrationManagerPanel.tsx`)**: panel completo de administración con KPIs, escáner QR integrado, barra de filtros, exportación Excel/Swiss Manager, tarjetas móviles (`< md`), tabla ordenable (`>= md`) y modal de detalle con código QR del boleto.
- **`SellerDashboard` (`src/components/dashboard/SellerDashboard.tsx`)**: orquestador principal con `LinearFlowStepper`, `CreateTournamentCard` (creación + edición), `TournamentDraftView` (vista previa privada) y `TournamentPublishedView` (enlace público + QR de registro).

---

## 5. Tipos (`src/types/supabase.ts`)
Incluye todos los tipos de dominio Supabase (`Tournament`, `TournamentCategory`, `Registration`, `UserWithAuth`) junto con los tipos del rediseño (`TournamentFlowState`, `QRValidationStatus`, `QRValidationResult`, `RegistrationFilterState`, `RegistrationKpis`, `SystemNotification`) y adaptadores de compatibilidad (`toSellerTournament`, `toSellerCategory`, `toParticipant`).

---

## 6. Comandos de Verificación
```bash
npx tsc --noEmit   # Verificación estricta TypeScript (0 errores)
npm test           # Suite de pruebas unitarias y de componentes (node + tsx)
npm run build      # Compilación de producción Next.js
```
