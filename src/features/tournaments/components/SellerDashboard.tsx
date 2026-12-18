"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CreateTournamentCard,
  type TournamentFormPayload,
} from "@/features/tournaments/components/CreateTournamentCard";
import { AuthLayout } from "@/features/auth/AuthLayout";
import { DashboardShell } from "@/features/dashboard/components/DashboardShell";
import { Skeleton, btnClass } from "@/features/dashboard/components/ui";
import { BrandMark } from "@/shared/components/ui/brand";
import { DraftHome, EmptyTournament, PublishedHome, TournamentHero } from "@/features/dashboard/components/TournamentHome";
import { PlayersScreen } from "@/features/dashboard/components/PlayersScreen";
import { AttendanceScreen } from "@/features/dashboard/components/AttendanceScreen";
import { PastTournaments } from "@/features/dashboard/components/PastTournaments";
import { SettingsScreen } from "@/features/dashboard/components/SettingsScreen";
import { ToastContainer } from "@/shared/components/ui/ToastContainer";
import { SystemProvider, useSystem } from "@/core/context/SystemContext";
import type { DashboardSection } from "@/core/types/supabase";

const TITLES: Record<DashboardSection, string> = {
  torneos: "Mi torneo",
  administracion: "Administración",
  asistencia: "Asistencia",
  configuracion: "Ajustes",
};

function SignedOutScreen() {
  return (
    <AuthLayout
      title="Tu torneo, jugada por jugada"
      subtitle="Vende boletos, recibe a tus jugadores y manda los pareos, todo desde el celular."
    >
      <Link href="/auth/login" className={btnClass("primary", "lg", "w-full")}>
        Iniciar sesión
      </Link>
      <p className="mt-8 px-1 text-sm leading-relaxed text-[#4A5A4D]">
        ¿Compraste un boleto? Entra a la página del torneo con tu correo, sin cuenta.
      </p>
    </AuthLayout>
  );
}

function LoadingScreen() {
  return (
    <div className="grid min-h-dvh place-items-center bg-[#1F4A24] text-white">
      <div className="waiting" role="status" aria-label="Cargando">
        <BrandMark />
      </div>
    </div>
  );
}

function SellerDashboardContent() {
  const {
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
    registrations,
    registrationsLoading,
    refreshActiveTournament,
    createActiveTournament,
    saveTournamentEdits,
    publishActiveTournament,
    unpublishActiveTournament,
    deleteActiveTournament,
    finishActiveTournament,
    updateRegistrationItem,
    toasts,
    notify,
  } = useSystem();

  const [formSubmitting, setFormSubmitting] = useState(false);
  const [creating, setCreating] = useState(false);
  const createInputRef = useRef<HTMLInputElement>(null);

  // Each section starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeNav, isEditingTournament, creating]);

  const handleCreateOrSaveTournament = async (payload: TournamentFormPayload) => {
    setFormSubmitting(true);
    try {
      if (isEditingTournament && activeTournament) {
        await saveTournamentEdits(
          activeTournament.id,
          {
            name: payload.name,
            description: payload.rules || null,
            date: payload.datetime,
            modality: payload.modality,
            venue: payload.venue,
            system: payload.system,
            rounds: payload.rounds,
            time_control: payload.timeControl,
            prize_mxn: payload.prize,
            organizer: payload.organizer || null,
            start_date: payload.startDate || null,
            end_date: payload.endDate || null,
            prize_money: payload.prize,
            rules: payload.rules || null,
            registration_close_at: payload.registrationDeadline || null,
          },
          payload.categories.map((c) => ({
            id: c.dbId,
            name: c.name,
            description: c.description || undefined,
            age_filter: c.ageFilter,
            min_age: c.minAge,
            max_age: c.maxAge,
            price_mxn: c.priceMxn,
            spots_total: c.spotsTotal,
          }))
        );
      } else {
        await createActiveTournament({
          name: payload.name,
          description: payload.rules || undefined,
          date: payload.datetime,
          modality: payload.modality,
          venue: payload.venue,
          system: payload.system,
          rounds: payload.rounds,
          time_control: payload.timeControl,
          prize_mxn: payload.prize,
          organizer: payload.organizer || undefined,
          start_date: payload.startDate || undefined,
          end_date: payload.endDate || undefined,
          prize_money: payload.prize,
          rules: payload.rules || undefined,
          registration_close_at: payload.registrationDeadline || undefined,
          require_approval: false,
          initialStatus: "Borrador",
          categories: payload.categories.map((c) => ({
            name: c.name,
            description: c.description || undefined,
            age_filter: c.ageFilter,
            min_age: c.minAge,
            max_age: c.maxAge,
            price_mxn: c.priceMxn,
            spots_total: c.spotsTotal,
          })),
        });
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  if (authLoading) return <LoadingScreen />;
  if (!isAuthenticated) return <SignedOutScreen />;

  const navigate = (section: DashboardSection) => {
    setIsEditingTournament(false);
    setCreating(false);
    setActiveNav(section);
  };

  const handleSignOut = async () => {
    const { error } = await signOut();
    if (error) notify(error, "error");
  };

  const goCreate = () => {
    setActiveNav("torneos");
    setCreating(true);
  };

  const showForm =
    activeNav === "torneos" &&
    ((isEditingTournament && activeTournament) || (flowState === "idle" && creating));

  const subtitle = activeNav !== "torneos" && activeTournament ? activeTournament.name : null;
  const showHero = activeNav === "torneos" && activeTournament && !dataLoading && !showForm;

  let content: ReactNode = null;
  if (activeNav === "torneos") {
    if (dataLoading) {
      content = (
        <Skeleton rows={3} className="h-16" />
      );
    } else if (showForm) {
      content = (
        <CreateTournamentCard
          key={isEditingTournament && activeTournament ? `edit-${activeTournament.id}` : "create-new"}
          nameInputRef={createInputRef}
          initialTournament={isEditingTournament ? activeTournament : null}
          isSubmitting={formSubmitting}
          defaultOrganizer={activeUser.name}
          onPublish={handleCreateOrSaveTournament}
          onCancelEdit={() => {
            setIsEditingTournament(false);
            setCreating(false);
          }}
        />
      );
    } else if (flowState === "draft" && activeTournament) {
      content = (
        <DraftHome
          tournament={activeTournament}
          onEdit={() => setIsEditingTournament(true)}
          onDelete={async (id) => {
            const ok = await deleteActiveTournament(id);
            if (ok) setCreating(false);
            return ok;
          }}
        />
      );
    } else if (flowState === "published" && activeTournament) {
      content = (
        <PublishedHome
          tournament={activeTournament}
          registrations={registrations}
          onEdit={() => setIsEditingTournament(true)}
          onFinish={finishActiveTournament}
          onOpenPlayers={() => navigate("administracion")}
          onOpenScanner={() => navigate("asistencia")}
        />
      );
    } else {
      content = (
        <>
          <EmptyTournament onCreate={goCreate} />
          {user && <PastTournaments userId={user.id} />}
        </>
      );
    }
  } else if (activeNav === "administracion") {
    content = (
      <PlayersScreen
        tournament={activeTournament}
        registrations={registrations}
        loading={registrationsLoading || dataLoading}
        onUpdate={updateRegistrationItem}
        onCreateTournament={() => navigate("torneos")}
      />
    );
  } else if (activeNav === "asistencia") {
    content = (
      <AttendanceScreen
        tournament={activeTournament}
        published={Boolean(activeTournament && flowState === "published")}
        registrations={registrations}
        loading={registrationsLoading || dataLoading}
        onUpdate={updateRegistrationItem}
        onGoToTournament={() => navigate("torneos")}
      />
    );
  } else {
    content = (
      <SettingsScreen
        user={{ name: activeUser.name, email: activeUser.email }}
        tournament={activeTournament}
        registrations={registrations}
        onTournamentChanged={refreshActiveTournament}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <>
      <DashboardShell
        active={activeNav}
        onNavigate={navigate}
        title={showForm ? (isEditingTournament ? "Editar torneo" : "Nuevo torneo") : TITLES[activeNav]}
        subtitle={subtitle}
        hero={
          showHero ? (
            <TournamentHero tournament={activeTournament} onPublish={publishActiveTournament} onPause={unpublishActiveTournament} />
          ) : undefined
        }
        user={{ name: activeUser.name, email: activeUser.email }}
        onSignOut={handleSignOut}
        playersCount={registrations.length}
        hideNav={Boolean(showForm)}
      >
        {content}
      </DashboardShell>
      <ToastContainer toasts={toasts} />
    </>
  );
}

/**
 * SellerDashboard — panel del organizador (mobile-first).
 * Torneo · Administración · Asistencia · Ajustes, con estado global en SystemProvider.
 */
export function SellerDashboard() {
  return (
    <SystemProvider>
      <SellerDashboardContent />
    </SystemProvider>
  );
}
