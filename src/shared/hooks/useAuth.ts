"use client";

import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/core/lib/errors";
import { createClient } from "@/core/supabase/client";
import { getOrganizer } from "@/core/supabase/session";
import type { Organizer } from "@/core/types/supabase";

interface AuthState {
  user: Organizer | null;
  loading: boolean;
  /** Hay sesión, pero no se pudo comprobar la cuenta (por ejemplo, sin internet). */
  error: string | null;
}

const SIGNED_OUT: AuthState = { user: null, loading: false, error: null };

/** Sesión del panel: solo cuentas de la tabla organizers. */
export function useAuth() {
  const [state, setState] = useState<AuthState>({ ...SIGNED_OUT, loading: true });

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return setState(SIGNED_OUT);

    const { data: organizer, error } = await getOrganizer();
    if (error) {
      // La sesión se renueva sola cada hora: un fallo de red ahí no debe cerrar
      // el panel a quien ya estaba dentro.
      return setState((prev) =>
        prev.user?.id === userId
          ? { ...prev, loading: false }
          : { user: null, loading: false, error: errorMessage(error, "No pudimos comprobar tu cuenta.") }
      );
    }
    if (!organizer) {
      await supabase.auth.signOut({ scope: "local" }); // no es organizador: sale solo del panel
      return setState(SIGNED_OUT);
    }
    setState({ user: organizer, loading: false, error: null });
  }, []);

  useEffect(() => {
    // Al suscribirse, Supabase avisa la sesión inicial: con eso se carga todo.
    const { data } = createClient().auth.onAuthStateChange((_event, session) => {
      if (session?.user) void load();
      else setState(SIGNED_OUT);
    });
    return () => data.subscription.unsubscribe();
  }, [load]);

  const retry = useCallback(() => {
    setState({ ...SIGNED_OUT, loading: true });
    void load();
  }, [load]);

  const signOut = useCallback(async (): Promise<{ error: string | null }> => {
    const { error } = await createClient().auth.signOut();
    if (error) return { error: errorMessage(error, "No se pudo cerrar la sesión. Inténtalo otra vez.") };
    setState(SIGNED_OUT);
    return { error: null };
  }, []);

  return { ...state, retry, signOut };
}
