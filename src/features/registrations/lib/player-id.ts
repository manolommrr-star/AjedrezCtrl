/**
 * Validación de CURP y celular (México) para el formulario de compra.
 *
 * CURP: 18 caracteres. Posiciones 5–10 = fecha de nacimiento (AAMMDD),
 * 11 = sexo (H/M/X), 12–13 = entidad, 17 = diferenciador de siglo
 * (dígito → 1900s, letra → 2000s) y 18 = dígito verificador.
 */

const CURP_PATTERN =
  /^[A-Z][AEIOUX][A-Z]{2}\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])[HMX](AS|BC|BS|CC|CL|CM|CS|CH|DF|DG|GT|GR|HG|JC|MC|MN|MS|NT|NL|OC|PL|QT|QR|SP|SL|SR|TC|TS|TL|VZ|YN|ZS|NE)[B-DF-HJ-NP-TV-Z]{3}[A-Z\d]\d$/;

const CHECK_ALPHABET = "0123456789ABCDEFGHIJKLMNÑOPQRSTUVWXYZ";

export const CURP_LENGTH = 18;
export const PHONE_LENGTH = 10;

/** Mayúsculas, sin espacios ni símbolos, máximo 18 caracteres. */
export function normalizeCurp(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9Ñ]/g, "")
    .slice(0, CURP_LENGTH);
}

function curpCheckDigit(first17: string): number {
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const value = CHECK_ALPHABET.indexOf(first17[i]);
    if (value < 0) return -1;
    sum += value * (18 - i);
  }
  return (10 - (sum % 10)) % 10;
}

/** Fecha de nacimiento ISO (AAAA-MM-DD) codificada en la CURP, o null. */
export function birthDateFromCurp(curp: string): string | null {
  if (curp.length < 17) return null;
  const yy = Number(curp.slice(4, 6));
  const mm = curp.slice(6, 8);
  const dd = curp.slice(8, 10);
  const century = /\d/.test(curp[16]) ? 1900 : 2000;
  const year = century + yy;
  const date = new Date(Date.UTC(year, Number(mm) - 1, Number(dd)));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== Number(mm) - 1 ||
    date.getUTCDate() !== Number(dd)
  ) {
    return null;
  }
  return `${year}-${mm}-${dd}`;
}

export type CurpCheck =
  | { ok: true; curp: string; birthDate: string }
  | { ok: false; reason: "incomplete" | "format" | "check_digit" | "birth_date" };

export function checkCurp(raw: string): CurpCheck {
  const curp = normalizeCurp(raw);
  if (curp.length < CURP_LENGTH) return { ok: false, reason: "incomplete" };
  if (!CURP_PATTERN.test(curp)) return { ok: false, reason: "format" };
  if (curpCheckDigit(curp.slice(0, 17)) !== Number(curp[17])) {
    return { ok: false, reason: "check_digit" };
  }
  const birthDate = birthDateFromCurp(curp);
  if (!birthDate || new Date(birthDate).getTime() > Date.now()) {
    return { ok: false, reason: "birth_date" };
  }
  return { ok: true, curp, birthDate };
}

/** En una categoría femenil, la CURP no puede indicar H. M y X pasan. */
export function curpFitsCategory(curp: string, category: { age_filter: string }): boolean {
  return category.age_filter !== "Femenil" || curp[10] !== "H";
}

/** Solo dígitos; quita el prefijo +52 / 52 si viene pegado. Máximo 10. */
export function phoneDigits(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > PHONE_LENGTH && digits.startsWith("52")) digits = digits.slice(2);
  return digits.slice(0, PHONE_LENGTH);
}

/** "5512345678" -> "55 1234 5678" mientras se escribe. */
export function formatPhone(raw: string): string {
  const d = phoneDigits(raw);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `${d.slice(0, 2)} ${d.slice(2)}`;
  return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
}

export function isValidPhone(raw: string): boolean {
  return phoneDigits(raw).length === PHONE_LENGTH;
}

/** Con José o María por delante, la CURP usa el segundo nombre. */
const SKIPPED_FIRST_NAMES = new Set(["JOSE", "J", "MARIA", "MA", "M"]);

/** "María José Núñez-Ríos" -> ["MARIA", "JOSE", "NUXEZ", "RIOS"]. La CURP cambia la Ñ por X. */
function nameWords(raw: string): string[] {
  return raw
    .normalize("NFC")
    .toUpperCase()
    .replace(/Ñ/g, "X")
    .normalize("NFD")
    .replace(/[\u0300-\u036f.'’`´]/g, "")
    .split(/[^A-Z]+/)
    .filter(Boolean);
}

export type NameCheck = "match" | "missing_surname" | "mismatch";

/**
 * Compara las iniciales del nombre con las de la CURP: primer apellido (letra 1),
 * segundo apellido (letra 3, X si no tiene) y nombre (letra 4).
 *
 * Acepta nombres y apellidos en cualquier orden, varios nombres, y apellidos
 * compuestos con o sin partícula ("de la Cruz"). La misma regla vive en la base:
 * curp_matches_name.
 */
export function checkNameMatchesCurp(name: string, curp: string): NameCheck {
  const initials = nameWords(name).map((w) => w[0]);
  const [first, , second, given] = normalizeCurp(curp).replace(/Ñ/g, "X");
  const noSecond = second === "X";
  const usesMiddleName = SKIPPED_FIRST_NAMES.has(nameWords(name)[0]);

  // Nombre primero: Ana López García
  let missingSurname = false;
  for (let i = 1; i < initials.length; i++) {
    if (initials[i] !== first) continue;
    const givenOk = initials[0] === given || (usesMiddleName && initials.slice(1, i).includes(given));
    if (!givenOk) continue;
    if (noSecond || initials.includes(second, i + 1)) return "match";
    if (i === initials.length - 1) missingSurname = true;
  }
  // Apellidos primero: López García Ana
  if (initials[0] === first) {
    const start = noSecond ? 0 : initials.indexOf(second, 1);
    if (start >= 0 && initials.includes(given, start + 1)) return "match";
  }
  return missingSurname ? "missing_surname" : "mismatch";
}
