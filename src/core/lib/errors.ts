export const OFFLINE = "Sin conexión. Revisa tu internet e inténtalo otra vez.";
export const SIGNED_OUT = "Tu sesión terminó. Entra otra vez.";

/** Reglas de la base que una persona sí puede corregir. */
export const RULES: Record<string, string> = {
  registrations_tournament_user_key: "Ya hay un boleto con este correo en este torneo.",
  registrations_category_curp_key: "Este jugador (CURP) ya tiene boleto en esta categoría.",
  tournaments_one_active_per_owner: "Ya tienes un torneo activo. Finalízalo o archívalo antes de abrir otro.",
  tournaments_close_before_start: "La venta debe cerrar a más tardar cuando empieza el torneo.",
  tournaments_end_after_start: "El último día no puede ser antes del inicio.",
  tournaments_numbers: "Revisa las rondas (de 1 a 30) y la bolsa de premios.",
  tournaments_text_limits: "Hay un texto vacío o demasiado largo. Revisa nombre, lugar, ritmo y reglas.",
  tournament_categories_spots_fit: "Una categoría tiene menos lugares que boletos vendidos.",
  tournament_categories_price: "El precio de una categoría debe estar entre $0 y $100,000.",
  tournament_categories_ages: "La edad mínima de una categoría es mayor que la máxima.",
  tournament_categories_name: "Una categoría no tiene nombre, o es demasiado largo.",
  registrations_curp_format: "La CURP no es válida. Revísala letra por letra.",
  registrations_text_limits: "Uno de los datos es demasiado largo.",
};

interface DbError {
  message?: string;
  code?: string;
  status?: number;
}

/** No hubo respuesta: cada navegador lo dice distinto. */
export function isOffline(error: DbError | null | undefined): boolean {
  return /failed to fetch|fetch failed|networkerror|load failed|network request failed|aborted|timed? ?out/i.test(error?.message ?? "");
}

/**
 * Mensaje para la persona. Los textos internos (en inglés o con nombres de
 * tablas) nunca se muestran: en su lugar va `fallback`, que dice qué no se pudo hacer.
 */
export function errorMessage(error: DbError | null | undefined, fallback: string): string {
  const message = error?.message ?? "";
  const code = error?.code ?? "";
  if (isOffline(error)) return OFFLINE;
  if (code === "P0001") return message; // escrito para la persona en la base
  if (code.startsWith("PGRST30") || error?.status === 401 || /jwt|auth session missing/i.test(message)) return SIGNED_OUT;
  if (code === "42501") return "Tu cuenta no tiene permiso para hacer esto.";
  if (error?.status === 429) return "Demasiadas jugadas seguidas. Espera un momento.";
  if (code === "23505" || code === "23514") {
    const rule = Object.keys(RULES).find((name) => message.includes(`"${name}"`));
    if (rule) return RULES[rule];
  }
  return fallback;
}

/** Supabase devuelve errores en inglés: tradúcelos a mensajes útiles. */
export function authErrorMessage(err: { message?: string; status?: number } | null | undefined): string {
  const msg = err?.message ?? "";
  const m = msg.toLowerCase();
  if (err?.status === 429 || m.includes("rate limit") || m.includes("security purposes"))
    return "Demasiadas jugadas seguidas. Espera un momento.";
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Confirma tu correo antes de entrar (revisa tu bandeja).";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Ya existe una cuenta con este correo. Inicia sesión.";
  if (m.includes("password should be at least") || m.includes("weak password"))
    return "La contraseña debe tener al menos 10 caracteres.";
  if (m.includes("should be different")) return "La nueva contraseña debe ser distinta a la anterior.";
  if (m.includes("auth session missing") || m.includes("could not authenticate"))
    return "El enlace ya no es válido o venció. Pide uno nuevo.";
  if (m.includes("signups not allowed")) return "Por ahora no se pueden crear cuentas nuevas.";
  if (isOffline(err)) return OFFLINE;
  if (m.includes("invalid") && m.includes("email")) return "Ese correo no parece válido.";
  // Los demás mensajes del servicio llegan en inglés: no se muestran.
  return /[áéíóúñ¿¡]|^Esta cuenta/i.test(msg) ? msg : "Algo salió mal. Inténtalo otra vez.";
}
