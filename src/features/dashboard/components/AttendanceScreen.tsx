"use client";

import { Check } from "lucide-react";
import { useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { paidWithMercadoPago } from "@/features/payments/mercado-pago";
import { formatTicketCode } from "@/features/qr-checkin/lib/qr-validation";
import { filterRegistrations, DEFAULT_REGISTRATION_FILTERS, isActiveRegistration, sortRegistrations } from "@/features/registrations/lib/table-utils";
import type { UpdatePlayerFn } from "@/features/dashboard/components/EditPlayerSheet";
import { StaffScannerLink } from "@/features/dashboard/components/StaffScannerLink";
import {
  ATTENDANCE_LABEL,
  Avatar,
  Btn,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  Progress,
  SearchField,
  Segmented,
  Sheet,
  Skeleton,
  formatMoney,
  labelClass,
} from "@/features/dashboard/components/ui";
import { Ticket, display } from "@/shared/components/ui/brand";
import { Rook } from "@/shared/components/ui/chess-pieces";

type Quick = "waiting" | "arrived" | "all";

const PAGE = 40;
const ATTENDANCE: Registration["attendance_status"][] = ["Presente", "Pendiente", "Ausente", "Retirado"];
const PAYMENT: Registration["payment_status"][] = ["Pagado", "Pendiente", "Exento"];

function timeOf(iso: string | null) {
  return iso ? new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" }) : "";
}

/**
 * Asistencia: el enlace del escáner (que vive solo en /escanear/<token>) y los
 * controles para corregir llegadas y cobros en la entrada. Las llegadas que
 * marca el escáner aparecen aquí en vivo.
 */
export function AttendanceScreen({
  tournament,
  published,
  registrations,
  loading,
  onUpdate,
  onGoToTournament,
}: {
  tournament: Tournament | null;
  published: boolean;
  registrations: Registration[];
  loading: boolean;
  onUpdate: UpdatePlayerFn;
  onGoToTournament: () => void;
}) {
  const [search, setSearch] = useState("");
  const [quick, setQuick] = useState<Quick>("waiting");
  const [visible, setVisible] = useState(PAGE);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const active = useMemo(() => registrations.filter(isActiveRegistration), [registrations]);
  const counts = useMemo(() => {
    let arrived = 0;
    let owedAtDoor = 0;
    for (const r of active) {
      if (r.attendance_status === "Presente") arrived += 1;
      else if (r.payment_status === "Pendiente") owedAtDoor += 1;
    }
    return { total: active.length, arrived, waiting: active.length - arrived, owedAtDoor };
  }, [active]);

  const filtered = useMemo(() => {
    const base = filterRegistrations(registrations, { ...DEFAULT_REGISTRATION_FILTERS, search });
    const byQuick =
      quick === "arrived"
        ? base.filter((r) => r.attendance_status === "Presente")
        : quick === "waiting"
          ? base.filter((r) => r.attendance_status !== "Presente" && isActiveRegistration(r))
          : base;
    return quick === "arrived"
      ? [...byQuick].sort((a, b) => (b.checked_in_at ?? "").localeCompare(a.checked_in_at ?? ""))
      : sortRegistrations(byQuick, "full_name", "asc");
  }, [registrations, search, quick]);

  const selected = registrations.find((r) => r.id === selectedId) ?? null;
  const categories = tournament?.categories ?? [];
  const categoryName = (r: Registration) =>
    r.category?.name ?? categories.find((c) => c.id === r.category_id)?.name ?? "General";

  const update = async (r: Registration, updates: Partial<Registration>) => {
    setBusyId(r.id);
    try {
      await onUpdate(r.id, updates);
    } finally {
      setBusyId(null);
    }
  };
  const setAttendance = (r: Registration, status: Registration["attendance_status"]) =>
    update(r, { attendance_status: status, checked_in_at: status === "Presente" ? new Date().toISOString() : null });
  const setPayment = (r: Registration, status: Registration["payment_status"]) =>
    update(r, { payment_status: status, paid_at: status === "Pagado" ? new Date().toISOString() : r.paid_at });

  if (!tournament || !published) {
    return (
      <EmptyState
        piece={Rook}
        title="La sala está vacía"
        action={
          <Btn variant="primary" size="lg" full onClick={onGoToTournament}>
            Ir a mi torneo
          </Btn>
        }
      >
        Publica tu torneo y aquí verás quién llega a su mesa.
      </EmptyState>
    );
  }

  const shown = filtered.slice(0, visible);

  return (
    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start lg:gap-6">
      <div className="min-w-0 space-y-3 lg:sticky lg:top-8">
        {/* Contador */}
        <div className="ticket-shadow rise">
          <Ticket
            compact
            stub={
              <>
                <span className={`${display} text-[26px] leading-none font-extrabold tabular-nums`}>{counts.waiting}</span>
                <span className="mt-0.5 text-xs leading-tight font-bold">por llegar</span>
              </>
            }
          >
            <span className="min-w-0 flex-1 py-1 pl-2">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-bold text-[#4A5A4D]">Llegaron</span>
                <span className={`${display} text-[30px] leading-none font-extrabold tabular-nums`}>
                  {counts.arrived}
                  <span className="text-lg text-[#7F9384]"> / {counts.total}</span>
                </span>
              </span>
              <span className="mt-2 block">
                <Progress value={counts.arrived} max={counts.total} />
              </span>
              {counts.owedAtDoor > 0 && (
                <span className="mt-1.5 block text-xs font-bold text-[#92400E]">
                  {counts.owedAtDoor} por cobrar en la entrada
                </span>
              )}
            </span>
          </Ticket>
        </div>

        <StaffScannerLink tournamentId={tournament.id} tournamentName={tournament.name} />
      </div>

      {/* Control de asistencia */}
      <section className="min-w-0">
        <h2 className="sr-only">Control de asistencia</h2>
        <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-linear-to-b from-[#F3F8EF] from-90% to-transparent px-4 pt-1 pb-3 lg:mx-0 lg:px-0">
          <SearchField
            value={search}
            onChange={(v) => {
              setSearch(v);
              setVisible(PAGE);
            }}
            placeholder="Nombre o código del boleto"
          />
          <ChipRow>
            {(
              [
                ["waiting", "Por llegar", counts.waiting],
                ["arrived", "Llegaron", counts.arrived],
                ["all", "Todos", registrations.length],
              ] as [Quick, string, number][]
            ).map(([key, label, n]) => (
              <Chip
                key={key}
                active={quick === key}
                onClick={() => {
                  setQuick(key);
                  setVisible(PAGE);
                }}
              >
                {label} <span className="ml-1 tabular-nums opacity-70">{n}</span>
              </Chip>
            ))}
          </ChipRow>
        </div>

        {loading ? (
          <Skeleton rows={3} className="h-14" />
        ) : filtered.length === 0 ? (
          <Card className="px-5 py-8 text-center text-[15px] text-[#4A5A4D]">
            {registrations.length === 0
              ? "Nadie ha movido todavía."
              : quick === "waiting" && !search
                ? "Tablero completo: ¡ya llegaron todos!"
                : "Casilla vacía: nadie coincide."}
          </Card>
        ) : (
          <>
            <Card className="overflow-hidden p-0">
              <ul className="divide-y divide-[#EAF2E4]">
                {shown.map((r) => {
                  const present = r.attendance_status === "Presente";
                  const other = r.attendance_status === "Ausente" || r.attendance_status === "Retirado";
                  return (
                    <li key={r.id} className="flex items-center">
                      <button
                        type="button"
                        onClick={() => setSelectedId(r.id)}
                        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-2 pl-3.5 text-left transition hover:bg-[#F9FCF7] active:bg-[#EAF2E4]"
                      >
                        <Avatar name={r.full_name} active={present} />
                        <span className="min-w-0">
                          <span className="block truncate text-[15px] leading-snug font-bold">{r.full_name}</span>
                          <span className="block truncate text-[13px] text-[#5C6B5F]">
                            {!present && r.payment_status === "Pendiente" && (
                              <span className="font-bold text-[#92400E]">Cobrar {formatMoney(Number(r.payment_amount ?? 0))} · </span>
                            )}
                            {present ? `Llegó ${timeOf(r.checked_in_at)}` : other ? ATTENDANCE_LABEL[r.attendance_status] : categoryName(r)}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void setAttendance(r, present ? "Pendiente" : "Presente")}
                        disabled={busyId === r.id}
                        aria-pressed={present}
                        aria-label={present ? `Quitar llegada de ${r.full_name}` : `Marcar llegada de ${r.full_name}`}
                        className="grid h-14 w-16 shrink-0 cursor-pointer place-items-center transition active:scale-90 disabled:opacity-50"
                      >
                        <span
                          className={`grid h-10 w-10 place-items-center rounded-full border-2 transition ${
                            present ? "border-[#81B64C] bg-[#81B64C] text-[#14210C]" : "border-[#B9CFAB] bg-white text-[#C9DABD]"
                          }`}
                        >
                          <Check className="h-5 w-5" strokeWidth={3} />
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
            <p className="mt-3 text-center text-[13px] text-[#5C6B5F]">
              {shown.length} de {filtered.length}. Toca la palomita cuando lleguen.
            </p>
            {filtered.length > visible && (
              <Btn full className="mt-3" onClick={() => setVisible((v) => v + PAGE)}>
                Ver más
              </Btn>
            )}
          </>
        )}
      </section>

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected?.full_name ?? ""}
        footer={
          selected && (
            <Btn
              variant={selected.attendance_status === "Presente" ? "secondary" : "primary"}
              size="lg"
              full
              loading={busyId === selected.id}
              icon={<Check className="h-5 w-5" strokeWidth={3} />}
              onClick={() => void setAttendance(selected, selected.attendance_status === "Presente" ? "Pendiente" : "Presente")}
            >
              {selected.attendance_status === "Presente" ? "Quitar llegada" : "Marcar llegada"}
            </Btn>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <p className="text-sm text-[#4A5A4D]">
              {categoryName(selected)}, <span className="font-mono font-semibold">{formatTicketCode(selected.ticket_code)}</span>
              {selected.attendance_status === "Presente" && selected.checked_in_at && <>, llegó {timeOf(selected.checked_in_at)}</>}
            </p>
            <div>
              <p className={labelClass}>Asistencia</p>
              <Segmented
                name="Asistencia"
                value={selected.attendance_status}
                options={ATTENDANCE}
                labels={ATTENDANCE_LABEL}
                disabled={busyId === selected.id}
                onChange={(v) => void setAttendance(selected, v)}
              />
            </div>
            <div>
              <p className={labelClass}>
                Pago
                {selected.payment_status === "Pendiente" && (
                  <span className="text-[#92400E]">: cobrar {formatMoney(Number(selected.payment_amount ?? 0))} en la entrada</span>
                )}
              </p>
              {paidWithMercadoPago(selected) ? (
                <p className="text-[15px] font-bold">
                  {selected.payment_status === "Reembolsado" ? "Devuelto" : "Pagado"} con Mercado Pago
                </p>
              ) : (
                <Segmented
                  name="Pago"
                  value={selected.payment_status}
                  options={PAYMENT}
                  disabled={busyId === selected.id}
                  onChange={(v) => void setPayment(selected, v)}
                />
              )}
              {selected.payment_status !== "Pendiente" && selected.payment_status !== "Exento" && (
                <p className="mt-2 px-1 text-[13px] leading-snug text-[#5C6B5F]">
                  {selected.payment_status === "Reembolsado"
                    ? "Se le devolvió el dinero: este boleto ya no entra."
                    : "Las devoluciones se hacen en Administración, en la ficha del jugador."}
                </p>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
