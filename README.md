# AjedrezCtrl

Panel para organizar torneos de ajedrez desde el celular: crear el torneo, vender boletos con QR, ver y exportar la lista de jugadores y registrar la llegada de cada uno el día del torneo.

**En línea:** https://manolommrr-star.github.io/AjedrezCtrl/

## Módulos

- **Torneo:** creación del torneo y accesos directos a las herramientas.
- **Administración:** datos de los jugadores y exportación (Excel, Swiss Manager, lista de firmas, CSV) para descargar o compartir por WhatsApp.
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

## Mercado Pago

Cada organizador conecta su cuenta en Ajustes y cobra directo en ella (OAuth y Checkout Pro). La plataforma cobra el 5% de cada boleto, descontado al organizador; se cambia en `supabase/functions/_shared/marketplace.ts` y hay que publicar las funciones y el sitio. Para eximir a un organizador, marca `fee_exempt` en la tabla `organizers` (Table Editor de Supabase) o usa `update public.organizers set fee_exempt = true where email = 'correo@ejemplo.com';`; aplica a los cobros que se abran desde ese momento. Los tokens se guardan cifrados y solo los usan las Edge Functions de `supabase/functions/`:

- `mercado-pago`: conectar la cuenta, abrir el cobro y confirmarlo al volver.
- `mercado-pago-webhook`: avisos de pago y reembolso (valida la firma).

Configuración, una sola vez, en [Tus integraciones](https://www.mercadopago.com.mx/developers/panel/app):

1. Crear una aplicación: Pagos online, Checkout Pro, API de Preferencias, modelo Marketplace (necesario para la comisión).
2. Redirect URL: `https://manolommrr-star.github.io/AjedrezCtrl/mercado-pago/` (idéntica) y activar PKCE.
3. Webhooks, modo productivo, evento Pagos: `https://heevarjoijuvmwxxcrgf.supabase.co/functions/v1/mercado-pago-webhook`.
4. Guardar como secretos de Edge Functions en Supabase: `MP_CLIENT_ID`, `MP_CLIENT_SECRET` y `MP_WEBHOOK_SECRET`. Nunca en el repositorio.

Las funciones se publican con `npx supabase functions deploy`. Si cambia el client secret, cada organizador debe volver a conectar su cuenta. Si cambia el dominio del sitio, definir también el secreto `SITE_URL`.

Cada 5 minutos la base revisa los cobros que se quedaron sin aviso y libera los apartados vencidos (tareas de `pg_cron`). El estado de cada cobro está en Administración, pestaña Pagos.

## Sitio de pruebas

Cada push a `main` publica también `/AjedrezCtrl/pruebas/`, con el mismo código, otro proyecto de Supabase (`cqzvioarychkrlvrdlud`) y otra aplicación de Mercado Pago, creada desde una cuenta de prueba. Ahí solo se usan cuentas de prueba: Mercado Pago no permite mezclarlas con cuentas reales.

- Las migraciones y las funciones se aplican a los dos proyectos: `npx supabase db push --remote=cqzvioarychkrlvrdlud` y `npx supabase functions deploy --remote=cqzvioarychkrlvrdlud`.
- Al comprar, "Entrar sin código" salta la verificación del correo. Usa la función `entrar-sin-codigo`, que `config.jsonc` solo instala en este proyecto y que se niega a funcionar en otro. No abre cuentas de organizador ni correos verificados que ya tengan boletos.
- Secretos propios: los tres de Mercado Pago, `SITE_URL` y `ENTORNO=pruebas`.
- La tarea `revisar-cobros` de `pg_cron` se reprogramó para llamar a la función de ese proyecto. Si se crea otra vez desde las migraciones, hay que repetirlo.

## Alta de un organizador

El registro está cerrado. En el editor SQL de Supabase y en este orden:

1. `select public.invite_organizer('correo@ejemplo.com', 'Nombre o club');`
2. Authentication, Add user, con ese correo y una contraseña de 10 caracteres o más.
3. `select public.invite_organizer('correo@ejemplo.com');` para activar el acceso.

Si el paso 2 dice que el correo ya existe y no lo creaste tú, no sigas con el 3. Para quitar el acceso: `update public.organizers set is_active = false where email = 'correo@ejemplo.com';`

## Respaldos

`npm run backup` guarda una copia restaurable de la base en `backups/` (fuera de git) y conserva las últimas 30. Necesita la sesión de la CLI (`npx supabase login`). El archivo tiene datos personales: no lo compartas. Para restaurar, sigue las instrucciones del inicio de `scripts/backup.mjs`.
