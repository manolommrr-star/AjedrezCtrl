/**
 * La app se publica como sitio estático (GitHub Pages), así que no hay rutas
 * dinámicas en el servidor: el torneo va en `?t=` y el token del escáner en
 * el `#` (no viaja al servidor ni queda en registros).
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** Sitio de pruebas: otra base de datos y solo cuentas de prueba de Mercado Pago. */
export const IS_TEST_SITE = process.env.NEXT_PUBLIC_ENTORNO === "pruebas";

export function tournamentPath(slug: string): string {
  return `/torneos/?t=${encodeURIComponent(slug)}`;
}

export function scannerPath(token: string): string {
  return `/escanear/#${token}`;
}

/** Dirección completa (con dominio y ruta base) para compartir o abrir fuera del router. */
export function absoluteUrl(path: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${BASE_PATH}${path}`;
}
