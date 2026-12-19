"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CreateTournamentCard } from "@/features/tournaments/components/CreateTournamentCard";
import { AuthLayout } from "@/features/auth/AuthLayout";
import { DashboardShell } from "@/features/dashboard/components/DashboardShell";
import { Btn, Skeleton, btnClass } from "@/features/dashboard/components/ui";
import { RetryNotice } from "@/features/dashboard/components/RetryNotice";
import { BrandMark } from "@/shared/components/ui/brand";
import { DraftHome, EmptyTournament, PublishedHome, TournamentHero } from "@/features/dashboard/components/TournamentHome";
import { PlayersScreen } from "@/features/dashboard/components/PlayersScreen";
import { AttendanceScreen } from "@/features/dashboard/components/AttendanceScreen";
import { PastTournaments } from "@/features/dashboard/components/PastTournaments";
import { SettingsScreen } from "@/features/dashboard/components/SettingsScreen";
import { ToastContainer } from "@/shared/components/ui/ToastContainer";
import { SystemProvider, useSystem } from "@/core/context/SystemContext";
import type { CategoryInput, DashboardSection, TournamentInput } from "@/core/types/supabase";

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

/** No se sabe si la cuenta o el torneo existen: se reintenta en vez de ofrecer crear uno. */
function LoadErrorScreen({ message, onRetry, onSignOut }: { message: string; onRetry: () => void; onSignOut: () => void }) {
  return (
    <AuthLayout title="El reloj se detuvo" subtitle={message}>
      <Btn variant="primary" size="lg" full onClick={onRetry}>
        Reintentar
      </Btn>
      <Btn variant="ghost" full className="mt-3" onClick={onSignOut}>
        Cerrar sesión
      </Btn>
    </AuthLayout>
  );
}

function SellerDashboardContent() {
  const {
    user,
    authLoading,
    signOut,
    activeTournament,
    flowState,
    isEditingTournament,
    setIsEditingTournament,
    activeNav,
    setActiveNav,
    dataLoading,
    loadError,
    retryLoad,
    registrations,
    registrationsError,
    refreshActiveTournament,
    refreshRegistrations,
    saveActiveTournament,
    publishTournament,
    setSalePaused,
    finishTournament,
    archiveTournament,
    restoreTournament,
    updateRegistrationItem,
    toasts,
    notify,
  } = useSystem();

  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);

  // Each section starts at the top.
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeNav, isEditingTournament, creating]);

  const handleSave = async (data: TournamentInput, categories: CategoryInput[]) => {
    setSaving(true);
    try {
      if (await saveActiveTournament(data, categories)) setCreating(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    const { error } = await signOut();
    if (error) notify(error, "error");
  };

  if (authLoading) return <LoadingScreen />;
  if (loadError) {
    return (
      <>
        <LoadErrorScreen message={loadError} onRetry={retryLoad} onSignOut={() => void handleSignOut()} />
        <ToastContainer toasts={toasts} />
      </>
    );
  }
  if (!user) return <SignedOutScreen />;

  const account = { name: user.full_name || user.email.split("@")[0], email: user.email };

  const navigate = (section: DashboardSection) => {
    setIsEditingTournament(false);
    setCreating(false);
    setActiveNav(section);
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
          initialTournament={isEditingTournament ? activeTournament : null}
          isSubmitting={saving}
          defaultOrganizer={account.name}
          onSave={handleSave}
          onCancel={() => {
            setIsEditingTournament(false);
            setCreating(false);
          }}
        />
      );
    } else if (flowState === "draft" && activeTournament) {
      content = (
        <DraftHome tournament={activeTournament} onEdit={() => setIsEditingTournament(true)} onArchive={archiveTournament} />
      );
    } else if (flowState === "published" && activeTournament) {
      content = (
        <PublishedHome
          tournament={activeTournament}
          registrations={registrations}
          onEdit={() => setIsEditingTournament(true)}
          onFinish={finishTournament}
          onArchive={archiveTournament}
          onOpenPlayers={() => navigate("administracion")}
          onOpenScanner={() => navigate("asistencia")}
        />
      );
    } else {
      content = (
        <>
          <EmptyTournament onCreate={goCreate} />
          <PastTournaments userId={user.id} onRestore={restoreTournament} />
        </>
      );
    }
  } else if (activeNav === "administracion") {
    content = (
      <PlayersScreen
        tournament={activeTournament}
        registrations={registrations}
        loading={dataLoading}
        onUpdate={updateRegistrationItem}
        onRefresh={refreshRegistrations}
        onCreateTournament={() => navigate("torneos")}
      />
    );
  } else if (activeNav === "asistencia") {
    content = (
      <AttendanceScreen
        tournament={activeTournament}
        published={Boolean(activeTournament && flowState === "published")}
        registrations={registrations}
        loading={dataLoading}
        onUpdate={updateRegistrationItem}
        onGoToTournament={() => navigate("torneos")}
      />
    );
  } else {
    content = (
      <SettingsScreen
        user={account}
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
            <TournamentHero tournament={activeTournament} onPublish={publishTournament} onSetPaused={setSalePaused} />
          ) : undefined
        }
        user={account}
        onSignOut={handleSignOut}
        playersCount={registrations.length}
        hideNav={Boolean(showForm)}
      >
        {registrationsError && activeTournament && !showForm && !dataLoading && (
          <RetryNotice
            className="mb-3"
            message={`${registrationsError}${registrations.length > 0 ? " Lo que ves puede no estar al día." : ""}`}
            onRetry={refreshRegistrations}
          />
        )}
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
