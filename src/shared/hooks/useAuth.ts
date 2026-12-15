"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/core/supabase/client";
import { absoluteUrl } from "@/core/lib/routes";
import type { UserWithAuth, AuthState, SignUpData, SignInData } from "@/core/types/supabase";

const NOT_ORGANIZER_ERROR = "Esta cuenta no tiene acceso al panel de organizador.";

/*
 * Solo las cuentas de la tabla organizers entran al panel. get_my_profile
 * devuelve null para cualquier otra (p. ej. compradores de boletos).
 */

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    isAuthenticated: false,
  });

  const supabase = createClient();

  const loadUser = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession();

    if (!session?.user) {
      setState({ user: null, loading: false, isAuthenticated: false });
      return;
    }

    // Perfil de organizador (null si la cuenta no es organizadora)
    const { data, error } = await supabase.rpc("get_my_profile");

    if (error) {
      console.error("Error loading profile:", error);
      setState({ user: null, loading: false, isAuthenticated: false });
      return;
    }

    if (!data) {
      // Not an organizer: leave the dashboard only ("local" keeps other sessions).
      await supabase.auth.signOut({ scope: "local" });
      setState({ user: null, loading: false, isAuthenticated: false });
      return;
    }

    const user = data as UserWithAuth;
    setState({ user, loading: false, isAuthenticated: true });
  }, [supabase]);

  useEffect(() => {
    // Supabase emits an INITIAL_SESSION event on subscription, which
    // resolves the initial loading state through this callback.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        void loadUser();
      } else {
        setState({ user: null, loading: false, isAuthenticated: false });
      }
    });

    return () => subscription.unsubscribe();
  }, [loadUser, supabase.auth]);

  const signUp = async (data: SignUpData): Promise<{ error: string | null }> => {
    setState(prev => ({ ...prev, loading: true }));

    const { error } = await supabase.auth.signUp({
      email: data.email,
      password: data.password,
      options: {
        data: {
          username: data.username,
          full_name: data.full_name,
        },
        emailRedirectTo: absoluteUrl("/"),
      },
    });

    if (error) {
      setState(prev => ({ ...prev, loading: false }));
      return { error: error.message };
    }

    return { error: null };
  };

  const signIn = async (data: SignInData): Promise<{ error: string | null }> => {
    setState(prev => ({ ...prev, loading: true }));

    const { error } = await supabase.auth.signInWithPassword({
      email: data.email,
      password: data.password,
    });

    if (error) {
      setState(prev => ({ ...prev, loading: false }));
      return { error: error.message };
    }

    const { data: profile } = await supabase.rpc("get_my_profile");
    if (!profile) {
      await supabase.auth.signOut({ scope: "local" });
      setState({ user: null, loading: false, isAuthenticated: false });
      return { error: NOT_ORGANIZER_ERROR };
    }

    // loadUser will be called via onAuthStateChange
    return { error: null };
  };

  const signOut = async (): Promise<{ error: string | null }> => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      return { error: error.message };
    }

    setState({ user: null, loading: false, isAuthenticated: false });
    return { error: null };
  };

  const updateProfile = async (updates: Partial<UserWithAuth>): Promise<{ error: string | null }> => {
    if (!state.user) return { error: "No user logged in" };

    // Solo el nombre del organizador es editable.
    const { error } = await (
      supabase.from("organizers") as unknown as {
        update: (values: { full_name: string | null }) => {
          eq: (column: string, value: string) => Promise<{ error: { message: string } | null }>;
        };
      }
    )
      .update({ full_name: updates.full_name ?? null })
      .eq("user_id", state.user.id);

    if (error) {
      return { error: error.message };
    }

    // Refresh user data
    await loadUser();
    return { error: null };
  };

  const refresh = useCallback(async () => {
    await loadUser();
  }, [loadUser]);

  return {
    user: state.user,
    loading: state.loading,
    isAuthenticated: state.isAuthenticated,
    signUp,
    signIn,
    signOut,
    // Backwards compatibility aliases
    login: signIn,
    logout: signOut,
    updateProfile,
    refresh,
  };
}