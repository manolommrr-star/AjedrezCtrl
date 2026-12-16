# AjedrezCtrl

Panel para organizar torneos de ajedrez desde el celular: crear el torneo, vender boletos con QR, ver y exportar la lista de jugadores y registrar la llegada de cada uno el día del torneo.

**En línea:** https://manolommrr-star.github.io/AjedrezCtrl/

## Módulos

- **Torneo:** creación del torneo y accesos directos a las herramientas.
- **Administración:** datos de los jugadores y exportación (Excel, Swiss Manager, lista de firmas, CSV).
- **Asistencia:** enlace de escáner QR para el staff y control de llegada.
- **Ajustes:** métricas de venta y Mercado Pago.

Páginas públicas: compra de boletos en `/torneos/?t=<slug>` y escáner del staff en `/escanear/#<token>`. El aviso de privacidad (`/privacidad/`) es un texto provisional.

## Tecnología

Next.js (exportación estática), React, Tailwind CSS y Supabase (base de datos, autenticación y reglas de seguridad). Todo el acceso a datos ocurre desde el navegador; la seguridad vive en las políticas y funciones de `supabase/migrations/`.

## Desarrollo local

1. `npm install`
2. Crea `.env.local` con `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
3. `npm run dev` y abre http://localhost:3000

Comprobaciones: `npm test`, `npm run lint` y `npx tsc --noEmit`.

## Publicación

Cada push a `main` ejecuta `.github/workflows/deploy.yml`: corre las pruebas, compila el sitio estático (`out/`) y lo publica en GitHub Pages.

## Base de datos

Los cambios de esquema van como migraciones en `supabase/migrations/` y se aplican con la CLI de Supabase (`supabase db push`).

## Respaldos

`npm run backup` guarda una copia restaurable de la base en `backups/` (fuera de git) y conserva las últimas 30. Necesita la sesión de la CLI (`npx supabase login`). El archivo tiene datos personales: no lo compartas. Para restaurar, sigue las instrucciones del inicio de `scripts/backup.mjs`.
