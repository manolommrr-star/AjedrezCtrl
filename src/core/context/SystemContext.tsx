"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { createClient } from "@/core/supabase/client";
import type {
  CategoryInput,
  DashboardSection,
  Organizer,
  Registration,
  ToastMessage,
  Tournament,
  TournamentFlowState,
  TournamentInput,
} from "@/core/types/supabase";
import {
  getActiveTournament,
  getTournamentRegistrations,
  saveTournament,
  updateRegistration,
  updateTournament,
  type Result,
} from "@/features/tournaments/services/tournaments-store";
import { useAuth } from "@/shared/hooks/useAuth";

interface SystemContextValue {
  user: Organizer | null;
  authLoading: boolean;
  signOut: () => Promise<{ error: string | null }>;

  activeTournament: Tournament | null;
  flowState: TournamentFlowState;
  isEditingTournament: boolean;
  setIsEditingTournament: (editing: boolean) => void;
  activeNav: DashboardSection;
  setActiveNav: (nav: DashboardSection) => void;

  dataLoading: boolean;
  /** No se pudo comprobar la cuenta o el torneo: no se sabe si hay uno. */
  loadError: string | null;
  retryLoad: () => void;

  registrations: Registration[];
  /** La lista de jugadores no está al día. */
  registrationsError: string | null;

  refreshActiveTournament: () => Promise<void>;
  refreshRegistrations: () => Promise<void>;
  saveActiveTournament: (data: TournamentInput, categories: CategoryInput[]) => Promise<boolean>;
  publishTournament: (id: number) => Promise<boolean>;
  setSalePaused: (id: number, paused: boolean) => Promise<boolean>;
  /** Cierra el torneo (queda de solo consulta en "Torneos anteriores"). */
  finishTournament: (id: number) => Promise<boolean>;
  /** Nada se borra: queda en "Torneos anteriores" y se puede recuperar. */
  archiveTournament: (id: number) => Promise<boolean>;
  restoreTournament: (id: number) => Promise<boolean>;
  updateRegistrationItem: (id: number, updates: Partial<Registration>) => Promise<Result<Registration>>;

  toasts: ToastMessage[];
  notify: (message: string, type: ToastMessage["type"]) => void;
}

const SystemContext = createContext<SystemContextValue | null>(null);

/** Aviso según lo que se cambió del jugador. */
function savedMessage(updates: Partial<Registration>): string {
  if (updates.attendance_status === "Presente") return "¡A su mesa! Llegada registrada.";
  if (updates.attendance_status === "Pendiente") return "Jugada deshecha: sigue por llegar.";
  if (updates.attendance_status) return "Asistencia anotada.";
  if (updates.payment_status === "Reembolsado") return "Devolución anotada: su lugar quedó libre.";
  if (updates.payment_status) return "Pago anotado.";
  return "Jugada anotada: datos guardados.";
}

const flowOf = (t: Tournament | null): TournamentFlowState =>
  !t ? "idle" : t.status === "Publicado" ? "published" : "draft";

let toastId = 0;

export function SystemProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, error: authError, retry: retryAuth, signOut } = useAuth();
  // La sesión se renueva sola (al volver a la pestaña) y entrega otro objeto con
  // la misma persona: se sigue el id para no recargar el panel completo.
  const userId = user?.id;
  const loadedFor = useRef<string | null>(null);

  const [activeTournament, setActiveTournament] = useState<Tournament | null>(null);
  const [isEditingTournament, setIsEditingTournament] = useState(false);
  const [activeNav, setActiveNav] = useState<DashboardSection>("torneos");
  const [dataLoading, setDataLoading] = useState(true);
  const [tournamentError, setTournamentError] = useState<string | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [registrationsError, setRegistrationsError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((message: string, type: ToastMessage["type"]) => {
    const id = ++toastId;
    setToasts((prev) => [...prev, { id, message, type }]);
    // Un error se lee completo: dura más.
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), type === "error" ? 7000 : 3500);
  }, []);

  const loadRegistrations = useCallback(async (tournamentId: number) => {
    const { data, error } = await getTournamentRegistrations(tournamentId);
    // Si falla se conserva la lista anterior, con aviso: una lista vacía parecería que nadie compró.
    if (data) setRegistrations(data);
    setRegistrationsError(error);
  }, []);

  const refreshActiveTournament = useCallback(async () => {
    if (!userId) {
      loadedFor.current = null;
      setActiveTournament(null);
      setRegistrations([]);
      setTournamentError(null);
      setDataLoading(false);
      return;
    }
    // El esqueleto solo sale la primera vez: después cerraría hojas y formularios abiertos.
    const first = loadedFor.current !== userId;
    if (first) setDataLoading(true);
    const { data, error } = await getActiveTournament(userId);
    if (error) {
      // Sin saber si hay torneo no se ofrece crear otro. Si ya se veía uno, se queda.
      if (first) setTournamentError(error);
      else notify(error, "error");
    } else {
      loadedFor.current = userId;
      setTournamentError(null);
      setActiveTournament(data);
      if (data) await loadRegistrations(data.id);
      else setRegistrations([]);
    }
    setDataLoading(false);
  }, [userId, loadRegistrations, notify]);

  useEffect(() => {
    if (authLoading) return;
    const timer = window.setTimeout(() => void refreshActiveTournament(), 0);
    return () => window.clearTimeout(timer);
  }, [authLoading, refreshActiveTournament]);

  const activeId = activeTournament?.id;
  const refreshRegistrations = useCallback(async () => {
    if (activeId) await loadRegistrations(activeId);
  }, [activeId, loadRegistrations]);

  // Boletos en vivo.
  useEffect(() => {
    if (!activeId) return;
    const supabase = createClient();
    let timer: number | undefined;
    // Junta ráfagas (varios escaneos seguidos).
    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void loadRegistrations(activeId), 400);
    };
    // Al volver a la pestaña pudo haber cambios mientras el celular dormía.
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshSoon();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", refreshSoon);
    const channel = supabase
      .channel(`tournament-regs-${activeId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "registrations", filter: `tournament_id=eq.${activeId}` },
        refreshSoon
      )
      .subscribe();

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", refreshSoon);
      void supabase.removeChannel(channel);
    };
  }, [activeId, loadRegistrations]);

  const saveActiveTournament = async (data: TournamentInput, categories: CategoryInput[]) => {
    const current = isEditingTournament ? activeTournament : null;
    const res = await saveTournament(data, categories, current ?? undefined);
    if (!res.data) {
      notify(res.error ?? "", "error");
      return false;
    }
    if (!current) setRegistrations([]);
    setActiveTournament(res.data);
    setIsEditingTournament(false);
    notify(current ? "Jugada anotada: cambios guardados." : "Tablero listo. Guardado como borrador.", "success");
    return true;
  };

  const change = async (id: number, changes: Parameters<typeof updateTournament>[1], done: string) => {
    const res = await updateTournament(id, changes);
    if (!res.data) {
      notify(res.error ?? "", "error");
      return false;
    }
    const active = res.data.status === "Borrador" || res.data.status === "Publicado";
    setActiveTournament(active ? res.data : null);
    if (!active) setRegistrations([]);
    notify(done, "success");
    return true;
  };

  const updateRegistrationItem = async (id: number, updates: Partial<Registration>) => {
    const res = await updateRegistration(id, updates);
    if (res.data) {
      const saved = res.data;
      setRegistrations((prev) => prev.map((r) => (r.id === id ? { ...r, ...saved } : r)));
      notify(savedMessage(updates), "success");
    } else {
      notify(res.error ?? "", "error");
    }
    return res;
  };

  const value: SystemContextValue = {
    user,
    authLoading,
    signOut,
    activeTournament,
    flowState: flowOf(activeTournament),
    isEditingTournament,
    setIsEditingTournament,
    activeNav,
    setActiveNav,
    dataLoading,
    loadError: authError ?? tournamentError,
    retryLoad: () => {
      if (authError) return retryAuth();
      setTournamentError(null);
      void refreshActiveTournament();
    },
    registrations,
    registrationsError,
    refreshActiveTournament,
    refreshRegistrations,
    saveActiveTournament,
    publishTournament: (id) => change(id, { status: "Publicado" }, "¡Primera jugada! La venta está abierta."),
    setSalePaused: (id, paused) =>
      change(id, { sale_paused: paused }, paused ? "Reloj detenido: venta en pausa." : "El reloj corre: venta abierta."),
    finishTournament: (id) => change(id, { status: "Finalizado" }, "Fin de la partida. Quedó en Torneos anteriores."),
    archiveTournament: (id) => change(id, { status: "Archivado" }, "Tablero guardado en Torneos anteriores."),
    restoreTournament: async (id) => {
      const restored = await change(id, { status: "Borrador" }, "De vuelta al tablero, como borrador.");
      if (restored) await loadRegistrations(id);
      return restored;
    },
    updateRegistrationItem,
    toasts,
    notify,
  };

  return <SystemContext.Provider value={value}>{children}</SystemContext.Provider>;
}

export function useSystem(): SystemContextValue {
  const ctx = useContext(SystemContext);
  if (!ctx) throw new Error("useSystem debe usarse dentro de un <SystemProvider>");
  return ctx;
}
