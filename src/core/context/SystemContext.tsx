"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAuth } from "@/shared/hooks/useAuth";
import { createClient } from "@/core/supabase/client";
import {
  createTournament,
  deleteTournament,
  getTournamentRegistrations,
  getUserActiveTournament,
  updateRegistration,
  updateTournament,
  updateTournamentWithCategories,
} from "@/features/tournaments/services/tournaments-store";
import type {
  CreateTournamentInput,
  DashboardSection,
  Registration,
  SellerUser,
  SystemNotification,
  ToastMessage,
  Tournament,
  TournamentFlowState,
  UpdateTournamentInput,
  UserWithAuth,
} from "@/core/types/supabase";

export interface SystemContextValue {
  // Auth
  user: UserWithAuth | null;
  activeUser: SellerUser;
  authLoading: boolean;
  isAuthenticated: boolean;
  signOut: () => Promise<{ error: string | null }>;

  // Linear Flow (idle -> draft -> published)
  activeTournament: Tournament | null;
  flowState: TournamentFlowState;
  isEditingTournament: boolean;
  setIsEditingTournament: (editing: boolean) => void;
  activeNav: DashboardSection;
  setActiveNav: (nav: DashboardSection) => void;

  // Loading & errors
  dataLoading: boolean;
  isLoadingSkeleton: boolean;
  setIsLoadingSkeleton: React.Dispatch<React.SetStateAction<boolean>>;
  registrationsLoading: boolean;
  systemError: string | null;

  // Registrations
  registrations: Registration[];
  pendingPaymentsCount: number;

  // Actions
  refreshActiveTournament: () => Promise<void>;
  refreshRegistrations: (tournamentId: number, silent?: boolean) => Promise<void>;
  createActiveTournament: (
    input: CreateTournamentInput
  ) => Promise<{ data: Tournament | null; error?: string }>;
  saveTournamentEdits: (
    id: number,
    updates: UpdateTournamentInput,
    categories?: Array<{
      id?: number;
      name: string;
      description?: string;
      age_filter: string;
      min_age?: number;
      max_age?: number;
      price_mxn: number;
      spots_total: number;
    }>
  ) => Promise<{ data: Tournament | null; error?: string }>;
  publishActiveTournament: (id: number) => Promise<boolean>;
  unpublishActiveTournament: (id: number) => Promise<boolean>;
  deleteActiveTournament: (id: number) => Promise<boolean>;
  /** Cierra el torneo (queda de solo consulta en "Torneos anteriores"). */
  finishActiveTournament: (id: number) => Promise<boolean>;
  updateRegistrationItem: (
    id: number,
    updates: Partial<Registration>
  ) => Promise<{ data: Registration | null; error?: string }>;

  // Notifications / Toasts
  notifications: SystemNotification[];
  toasts: ToastMessage[];
  notify: (
    message: string,
    type?: SystemNotification["type"]
  ) => void;
  dismissNotification: (id: string) => void;
}

const SystemContext = createContext<SystemContextValue | null>(null);

/** Aviso según lo que se cambió del jugador. */
function savedMessage(updates: Partial<Registration>): string {
  if (updates.attendance_status === "Presente") return "¡A su mesa! Llegada registrada.";
  if (updates.attendance_status === "Pendiente") return "Jugada deshecha: sigue por llegar.";
  if (updates.attendance_status) return "Asistencia anotada.";
  if (updates.payment_status) return "Pago anotado.";
  return "Jugada anotada: datos guardados.";
}

export function deriveFlowState(
  tournament: Tournament | null
): TournamentFlowState {
  if (!tournament) return "idle";
  return tournament.status === "Publicado" ? "published" : "draft";
}

export function SystemProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading, isAuthenticated, signOut } = useAuth();
  // La sesión se renueva sola (al volver a la pestaña) y entrega otro objeto con
  // la misma persona: se sigue el id para no recargar el panel completo.
  const userId = user?.id;
  const loadedFor = useRef<string | null>(null);

  const [activeTournament, setActiveTournament] = useState<Tournament | null>(
    null
  );
  const [flowState, setFlowState] = useState<TournamentFlowState>("idle");
  const [isEditingTournament, setIsEditingTournament] = useState(false);
  const [activeNav, setActiveNav] = useState<DashboardSection>("torneos");

  const [dataLoading, setDataLoading] = useState(true);
  const [isLoadingSkeleton, setIsLoadingSkeleton] = useState(false);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [systemError, setSystemError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<SystemNotification[]>([]);

  const dismissNotification = useCallback((id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, type: SystemNotification["type"] = "info") => {
      const id = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
      setNotifications((prev) => [
        ...prev,
        { id, message, type, createdAt: Date.now() },
      ]);
      setTimeout(() => {
        setNotifications((prev) => prev.filter((n) => n.id !== id));
      }, 3500);
    },
    []
  );

  const toasts = useMemo<ToastMessage[]>(
    () =>
      notifications.map((n, idx) => ({
        id: n.createdAt + idx,
        message: n.message,
        type: n.type === "error" ? "error" : "success",
      })),
    [notifications]
  );

  const activeUser = useMemo<SellerUser>(() => {
    const name = user?.full_name || user?.username || "Organizador";
    const initials =
      name
        .split(" ")
        .filter(Boolean)
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2) || "OR";

    return {
      id: user?.id ?? "",
      name,
      initials,
      email: user?.email ?? "",
      flair: user?.role ?? "organizer",
      verified: Boolean(user?.is_verified),
      mpConnected: false,
      monthlyRevenueMxn: registrations
        .filter((r) => r.payment_status === "Pagado")
        .reduce((acc, r) => acc + Number(r.payment_amount ?? 0), 0),
    };
  }, [user, registrations]);

  const refreshRegistrations = useCallback(
    async (tournamentId: number, silent = false) => {

      if (!silent) setRegistrationsLoading(true);
      try {
        const res = await getTournamentRegistrations(tournamentId);
        if (res.error) {
          setSystemError(res.error.message);
        } else {
          setRegistrations(res.data ?? []);
          setSystemError(null);
        }
      } catch {
        setSystemError("No pudimos traer a los jugadores.");
      } finally {
        setRegistrationsLoading(false);
      }
    },
    []
  );

  const refreshActiveTournament = useCallback(async () => {
    if (!userId) {
      loadedFor.current = null;
      setActiveTournament(null);
      setFlowState("idle");
      setRegistrations([]);
      setDataLoading(false);
      return;
    }

    // El esqueleto solo sale la primera vez: después cerraría hojas y formularios abiertos.
    const first = loadedFor.current !== userId;
    if (first) setDataLoading(true);
    setSystemError(null);
    try {
      const res = await getUserActiveTournament(userId);
      if (res.data) {
        setActiveTournament(res.data);
        setFlowState(deriveFlowState(res.data));
        await refreshRegistrations(res.data.id, !first);
        loadedFor.current = userId;
      } else {
        setActiveTournament(null);
        setFlowState("idle");
        setRegistrations([]);
      }
    } catch {
      setActiveTournament(null);
      setFlowState("idle");
      setRegistrations([]);
    } finally {
      setDataLoading(false);
    }
  }, [userId, refreshRegistrations]);

  useEffect(() => {
    if (authLoading) return;
    const timerId = window.setTimeout(() => {
      void refreshActiveTournament();
    }, 0);
    return () => window.clearTimeout(timerId);
  }, [authLoading, refreshActiveTournament]);

  // Real-time subscription for active tournament registrations
  useEffect(() => {
    if (!activeTournament?.id) return;
    const supabase = createClient();
    const id = activeTournament.id;
    let timer: number | undefined;
    // Junta ráfagas (varios escaneos seguidos) y no muestra el esqueleto de carga.
    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void refreshRegistrations(id, true), 400);
    };
    // Al volver a la pestaña pudo haber cambios mientras el celular dormía.
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshSoon();
    };
    document.addEventListener("visibilitychange", onVisible);
    const channel = supabase
      .channel(`tournament-regs-${activeTournament.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "registrations",
          filter: `tournament_id=eq.${activeTournament.id}`,
        },
        refreshSoon
      )
      .subscribe();

    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      void supabase.removeChannel(channel);
    };
  }, [activeTournament?.id, refreshRegistrations]);

  const createActiveTournament = useCallback(
    async (input: CreateTournamentInput) => {
      const res = await createTournament({
        ...input,
        initialStatus: "Borrador",
      });
      if (res.error || !res.data) {
        const msg = res.error?.message || "No se pudo crear el torneo.";
        notify(msg, "error");
        return { data: null, error: msg };
      }

      setActiveTournament(res.data);
      setFlowState("draft");
      setIsEditingTournament(false);
      setRegistrations([]);
      notify("Tablero listo. Guardado como borrador.", "success");
      return { data: res.data };
    },
    [notify]
  );

  const saveTournamentEdits = useCallback(
    async (
      id: number,
      updates: UpdateTournamentInput,
      categories?: Array<{
        id?: number;
        name: string;
        description?: string;
        age_filter: string;
        min_age?: number;
        max_age?: number;
        price_mxn: number;
        spots_total: number;
      }>
    ) => {
      const res = await updateTournamentWithCategories(id, updates, categories);
      if (res.error || !res.data) {
        const msg = res.error?.message || "No se pudieron guardar los cambios.";
        notify(msg, "error");
        return { data: null, error: msg };
      }
      setActiveTournament(res.data);
      setFlowState(deriveFlowState(res.data));
      setIsEditingTournament(false);
      notify("Jugada anotada: cambios guardados.", "success");
      return { data: res.data };
    },
    [notify]
  );

  const publishActiveTournament = useCallback(
    async (id: number) => {
      const res = await updateTournament(id, { status: "Publicado" });
      if (res.error || !res.data) {
        notify(
          `No se abrió la venta: ${res.error?.message || "intenta de nuevo"}`,
          "error"
        );
        return false;
      }
      setActiveTournament(res.data);
      setFlowState("published");
      setIsEditingTournament(false);
      notify("¡Primera jugada! La venta está abierta.", "success");
      return true;
    },
    [notify]
  );

  const unpublishActiveTournament = useCallback(
    async (id: number) => {
      const res = await updateTournament(id, { status: "Borrador" });
      if (res.error || !res.data) {
        notify(
          `No se pausó la venta: ${res.error?.message || "intenta de nuevo"}`,
          "error"
        );
        return false;
      }
      setActiveTournament(res.data);
      setFlowState("draft");
      notify("Reloj detenido: venta en pausa.", "success");
      return true;
    },
    [notify]
  );

  const deleteActiveTournament = useCallback(
    async (id: number) => {
      const res = await deleteTournament(id);
      if (res.error) {
        notify(`No se eliminó: ${res.error.message}`, "error");
        return false;
      }
      setActiveTournament(null);
      setFlowState("idle");
      setIsEditingTournament(false);
      setRegistrations([]);
      notify("Tablero despejado: borrador eliminado.", "success");
      return true;
    },
    [notify]
  );

  const updateRegistrationItem = useCallback(
    async (id: number, updates: Partial<Registration>) => {
      const res = await updateRegistration(id, updates);
      if (res.error || !res.data) {
        const msg = res.error?.message || "No se guardó el cambio. Inténtalo otra vez.";
        notify(msg, "error");
        return { data: null, error: msg };
      }
      setRegistrations((prev) =>
        prev.map((r) => (r.id === id ? { ...r, ...res.data } : r))
      );
      notify(savedMessage(updates), "success");
      return { data: res.data };
    },
    [notify]
  );

  const finishActiveTournament = useCallback(
    async (id: number) => {
      const res = await updateTournament(id, { status: "Finalizado" });
      if (res.error || !res.data) {
        notify(`No se pudo finalizar: ${res.error?.message || "intenta de nuevo"}`, "error");
        return false;
      }
      setActiveTournament(null);
      setFlowState("idle");
      setIsEditingTournament(false);
      setRegistrations([]);
      notify("Fin de la partida. Quedó en Torneos anteriores.", "success");
      return true;
    },
    [notify]
  );

  const pendingPaymentsCount = useMemo(
    () => registrations.filter((r) => r.payment_status === "Pendiente").length,
    [registrations]
  );

  const value: SystemContextValue = {
    user,
    activeUser,
    authLoading,
    isAuthenticated,
    signOut,
    activeTournament,
    flowState,
    isEditingTournament,
    setIsEditingTournament,
    activeNav,
    setActiveNav,
    dataLoading,
    isLoadingSkeleton,
    setIsLoadingSkeleton,
    registrationsLoading,
    systemError,
    registrations,
    pendingPaymentsCount,
    refreshActiveTournament,
    refreshRegistrations,
    createActiveTournament,
    saveTournamentEdits,
    publishActiveTournament,
    unpublishActiveTournament,
    deleteActiveTournament,
    updateRegistrationItem,
    finishActiveTournament,
    notifications,
    toasts,
    notify,
    dismissNotification,
  };

  return (
    <SystemContext.Provider value={value}>{children}</SystemContext.Provider>
  );
}

export function useSystem(): SystemContextValue {
  const ctx = useContext(SystemContext);
  if (!ctx) {
    throw new Error("useSystem debe usarse dentro de un <SystemProvider>");
  }
  return ctx;
}
