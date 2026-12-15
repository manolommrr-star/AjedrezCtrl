# Sistema de Diseño Minimalista — AjedrezCtrl

## 1. Principios de Diseño
- **Mobile-first desde 320px**: Toda vista se diseña primero para pantallas de una columna (`320px`+) con áreas táctiles mínimas de `36px–48px` y navegación inferior fija en móvil (`< lg`).
- **Minimalismo funcional**: Superficies limpias (`bg-white`, `rounded-lg`, `border-[#E5E7EB]`, `shadow-sm`), espacio en blanco generoso y cero adornos innecesarios.
- **Flujo lineal estricto**: Un único torneo activo por usuario avanzando de forma predecible por `idle -> draft -> published`.
- **Accesibilidad (a11y)**: Etiquetas asociadas (`htmlFor`), regiones vivas (`aria-live="polite"`, `role="status"`), indicadores `aria-busy`, `aria-current="step"` en el stepper y foco visible (`focus-visible:ring-2`).

---

## 2. Paleta de Colores

| Token | Valor | Uso principal |
|---|---|---|
| Primary (`--primary`) | `#81B64C` | Botones primarios, indicadores activos, bordes seleccionados |
| Primary Hover | `#6A9A3D` | Hover de acciones primarias |
| Primary Active | `#5A8532` | Estado active en botones primarios |
| Primary Soft | `#E8F5E0` | Badges positivos, fondos suaves de estado activo |
| Primary Dark Text | `#2E7D32` | Texto legible sobre fondos `#E8F5E0` |
| Ink / Dark Surface (`--text-main`) | `#262421` | Tipografía principal, variante `secondary` y visor de cámara |
| App Canvas (`--bg-app`) | `#F7F8FA` | Fondo general de la aplicación |
| Surface Card | `#FFFFFF` | Tarjetas, modales y tablas |
| Subtle Surface | `#F9FAFB` | Bloques internos de formularios y cabeceras de tabla |
| Border (`--border-color`) | `#E5E7EB` | Bordes de tarjetas, inputs, tablas y divisores |
| Secondary Text | `text-gray-600` / `text-gray-700` | Subtítulos, metadatos y etiquetas secundarias |
| Danger | `#DC2626` / `#FEE2E2` | Acciones destructivas, `❌ CupoAgotado`, alertas de error |
| Warning | `#D97706` / `#FEF3C7` | Pagos pendientes y estado `❌ YaUsado` |

---

## 3. Breakpoints Mobile-First

| Prefijo | Ancho mínimo | Comportamiento de layout |
|---|---|---|
| Base (default) | `320px` | 1 columna, botones apilados (`w-full`), tarjetas de participantes en lugar de tabla, barra inferior móvil. |
| `sm` | `640px` | Grids de 2 columnas, botones en fila (`sm:w-auto`), filtros expandidos. |
| `md` | `768px` | Transición de tarjetas móviles a tabla ordenable en `RegistrationManagerPanel`. |
| `lg` | `1024px` | Sidebar fijo izquierdo (`240px`), grids de 3–5 columnas para KPIs y filtros. |
| `xl` | `1280px` | Contenedor máximo `1600px` con densidad cómoda en pantallas amplias. |

---

## 4. Tipografía y Geometría

- **Fuente**: `Inter` (`--font-inter`) vía `next/font/google`.
- **Escala móvil -> desktop**:
  - Título de página: `text-base sm:text-xl font-bold text-[#262421]`
  - Título de tarjeta: `text-base sm:text-lg font-semibold text-[#262421]`
  - Cuerpo / inputs: `text-sm text-[#262421]`
  - Etiquetas / metadata: `text-xs text-gray-600` / `text-[11px] uppercase tracking-wider`
- **Radios y elevación**:
  - Estándar global: `rounded-lg` y `shadow-sm` en botones, tarjetas, inputs y modales.
  - Consistencia de texto secundario: `text-gray-700` y `text-gray-600`.

---

## 5. Flujo Lineal del Torneo

```text
[IDLE: Sin torneo activo]
   │  CreateTournamentCard -> createActiveTournament()
   ▼
[DRAFT: Previsualización privada admin (status = 'Borrador')]
   │  Editar (saveTournamentEdits) / Eliminar (deleteActiveTournament -> IDLE)
   │  Publicar (publishActiveTournament)
   ▼
[PUBLISHED: Enlace público + Inscripciones + QR (status = 'Publicado')]
   │  Volver a borrador (unpublishActiveTournament -> DRAFT)
   │  Gestionar inscripciones -> RegistrationManagerPanel + CameraScanner + Export
```

---

## 6. Estados Visuales del Escáner QR

| Estado | Etiqueta UI | Estilo | Condición |
|---|---|---|---|
| `valid` | `✅ Válido` | Borde `#81B64C`, fondo `#E8F5E0`, texto `#2E7D32` | Boleto encontrado, no usado y con cupo disponible en la categoría. |
| `already_used` | `❌ YaUsado` | Borde `#D97706`, fondo `#FEF3C7`, texto `#92400E` | El participante ya tiene `attendance_status === "Presente"`. |
| `capacity_exhausted` | `❌ CupoAgotado` | Borde `#DC2626`, fondo `#FEE2E2`, texto `#B91C1C` | `spots_total <= 0` o asistentes confirmados alcanzaron `spots_total`. |
| `not_found` / `invalid_format` | `❌ Código inválido` | Borde `#DC2626/60`, fondo `#FEF2F2`, texto `#B91C1C` | El código no coincide con el torneo activo o está mal formado. |
