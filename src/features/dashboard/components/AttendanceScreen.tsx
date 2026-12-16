"use client";

import { Check, ClipboardCheck, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { paidWithMercadoPago } from "@/features/payments/mercado-pago";
import { formatTicketCode } from "@/features/qr-checkin/lib/qr-validation";
import { filterRegistrations, DEFAULT_REGISTRATION_FILTERS, isActiveRegistration, sortRegistrations } from "@/features/registrations/lib/table-utils";
import { StaffScannerLink } from "@/features/dashboard/components/StaffScannerLink";
import {
  ATTENDANCE_LABEL,
  Btn,
  Card,
  Progress,
  Segmented,
  Sheet,
  formatMoney,
  initials,
  labelClass,
} from "@/features/dashboard/components/ui";

type UpdateFn = (id: number, updates: Partial<Registration>) => Promise<{ data: Registration | null; error?: string }>;
type Quick = "waiting" | "arrived" | "all";

const PAGE = 40;
const ATTENDANCE: Registration["attendance_status"][] = ["Presente", "Pendiente", "Ausente", "Retirado"];
const PAYMENT: Registration["payment_status"][] = ["Pagado", "Pendiente", "Exento", "Reembolsado"];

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
  onUpdate: UpdateFn;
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
      <div className="flex flex-col items-center px-2 pt-12 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#E6F2DE] text-[#2A6B2E]">
          <ClipboardCheck className="h-8 w-8" />
        </span>
        <h2 className="mt-5 text-xl font-extrabold">Aún no hay asistencia que tomar</h2>
        <p className="mt-2 max-w-xs text-[15px] text-[#5C6B5F]">
          Cuando publiques tu torneo, aquí generas el escáner de boletos y ves quién va llegando.
        </p>
        <Btn variant="primary" size="lg" className="mt-6 w-full max-w-xs" onClick={onGoToTournament}>
          Ir a mi torneo
        </Btn>
      </div>
    );
  }

  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-4">
      {/* Contador */}
      <Card>
        <div className="flex items-baseline justify-between">
          <span className="text-[13px] font-semibold text-[#5C6B5F]">Llegaron</span>
          <span className="text-[13px] text-[#5C6B5F]">
            {counts.waiting} por llegar
            {counts.owedAtDoor > 0 && <span className="font-semibold text-[#92400E]"> · {counts.owedAtDoor} por cobrar</span>}
          </span>
        </div>
        <p className="mt-1 text-3xl font-extrabold tracking-tight">
          {counts.arrived}
          <span className="text-lg font-bold text-[#7F9384]"> / {counts.total}</span>
        </p>
        <div className="mt-2">
          <Progress value={counts.arrived} max={counts.total} />
        </div>
      </Card>

      <StaffScannerLink tournamentId={tournament.id} tournamentName={tournament.name} />

      {/* Control de asistencia */}
      <div>
        <p className="mb-2 text-[13px] font-bold tracking-wide text-[#5C6B5F] uppercase">Control de asistencia</p>
        <div className="sticky top-[var(--dash-header,64px)] z-10 -mx-4 bg-[#F3F8EF]/95 px-4 pt-1 pb-3 backdrop-blur">
          <label className="relative block">
            <span className="sr-only">Buscar jugador</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#7F9384]" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisible(PAGE);
              }}
              placeholder="Nombre o código del boleto…"
              enterKeyHint="search"
              className="h-12 w-full rounded-xl border border-[#DCE8D4] bg-white pr-10 pl-11 text-base outline-none focus:border-[#81B64C] focus:ring-2 focus:ring-[#81B64C]/25"
            />
            {search && (
              <button
                type="button"
                aria-label="Borrar búsqueda"
                onClick={() => setSearch("")}
                className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#5C6B5F] active:bg-black/5"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          <div className="mt-2.5 flex gap-2 overflow-x-auto [scrollbar-width:none]">
            {(
              [
                ["waiting", `Por llegar · ${counts.waiting}`],
                ["arrived", `Llegaron · ${counts.arrived}`],
                ["all", `Todos · ${registrations.length}`],
              ] as [Quick, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setQuick(key);
                  setVisible(PAGE);
                }}
                aria-pressed={quick === key}
                className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-bold whitespace-nowrap transition ${
                  quick === key ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white text-[#2F3D32]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-shimmer h-[72px] rounded-2xl" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <Card className="py-10 text-center text-[15px] text-[#5C6B5F]">
            {registrations.length === 0
              ? "Todavía nadie compra boleto."
              : quick === "waiting" && !search
                ? "¡Ya llegaron todos!"
                : "Nadie coincide con la búsqueda."}
          </Card>
        ) : (
          <>
            <ul className="overflow-hidden rounded-2xl border border-[#DCE8D4] bg-white">
              {shown.map((r) => {
                const present = r.attendance_status === "Presente";
                const other = r.attendance_status === "Ausente" || r.attendance_status === "Retirado";
                return (
                  <li key={r.id} className="flex items-center border-b border-[#EAF2E4] last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setSelectedId(r.id)}
                      className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-3 pl-4 text-left active:bg-[#F7FBF4]"
                    >
                      <span
                        className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ${
                          present ? "bg-[#E6F2DE] text-[#2A6B2E]" : "bg-[#F3F8EF] text-[#5C6B5F]"
                        }`}
                      >
                        {initials(r.full_name)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-bold">{r.full_name}</span>
                        <span className="block truncate text-[13px] text-[#5C6B5F]">
                          {present
                            ? `Llegó ${timeOf(r.checked_in_at)}`
                            : other
                              ? ATTENDANCE_LABEL[r.attendance_status]
                              : `${categoryName(r)} · ${formatTicketCode(r.ticket_code)}`}
                          {!present && r.payment_status === "Pendiente" && (
                            <span className="font-semibold text-[#92400E]"> · Cobrar {formatMoney(Number(r.payment_amount ?? 0))}</span>
                          )}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void setAttendance(r, present ? "Pendiente" : "Presente")}
                      disabled={busyId === r.id}
                      aria-pressed={present}
                      aria-label={present ? `Quitar llegada de ${r.full_name}` : `Marcar llegada de ${r.full_name}`}
                      className="grid h-[68px] w-16 shrink-0 cursor-pointer place-items-center disabled:opacity-50"
                    >
                      <span
                        className={`grid h-11 w-11 place-items-center rounded-full border-2 transition ${
                          present ? "border-[#81B64C] bg-[#81B64C] text-[#14210C]" : "border-[#C9DABD] bg-white text-transparent"
                        }`}
                      >
                        <Check className="h-5 w-5" strokeWidth={3} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-center text-[13px] text-[#5C6B5F]">
              {shown.length} de {filtered.length} · toca ✓ para marcar o quitar una llegada
            </p>
            {filtered.length > visible && (
              <Btn full className="mt-3" onClick={() => setVisible((v) => v + PAGE)}>
                Ver más
              </Btn>
            )}
          </>
        )}
      </div>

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
          <div className="space-y-5">
            <p className="text-[15px] text-[#5C6B5F]">
              {categoryName(selected)} · <span className="font-mono font-semibold">{formatTicketCode(selected.ticket_code)}</span>
              {selected.attendance_status === "Presente" && selected.checked_in_at && <> · llegó {timeOf(selected.checked_in_at)}</>}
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
                  <span className="font-normal text-[#92400E]"> · cobrar {formatMoney(Number(selected.payment_amount ?? 0))} en la entrada</span>
                )}
              </p>
              <Segmented
                name="Pago"
                value={selected.payment_status}
                options={PAYMENT}
                disabled={busyId === selected.id}
                onChange={(v) => void setPayment(selected, v)}
              />
              {paidWithMercadoPago(selected) && (
                <p className="mt-2 text-[13px] leading-snug text-[#5C6B5F]">
                  Se pagó con Mercado Pago. Para devolver el dinero, haz el reembolso en tu cuenta de Mercado Pago: el boleto
                  se marca solo. Cambiarlo aquí no devuelve el dinero.
                </p>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
