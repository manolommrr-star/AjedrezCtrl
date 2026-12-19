"use client";

import { ChevronRight, MessageCircle, Pencil, Phone, SlidersHorizontal, Undo2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import type { Registration, RegistrationFilterState, Tournament } from "@/core/types/supabase";
import { EditPlayerSheet, type UpdatePlayerFn } from "@/features/dashboard/components/EditPlayerSheet";
import { ExportPanel } from "@/features/dashboard/components/ExportPanel";
import {
  ATTENDANCE_LABEL,
  Avatar,
  Badge,
  Btn,
  Card,
  Chip,
  ChipRow,
  DataList,
  EmptyState,
  SearchField,
  Segmented,
  Sheet,
  Skeleton,
  btnClass,
  formatMoney,
  labelClass,
} from "@/features/dashboard/components/ui";
import { PaymentsPanel } from "@/features/payments/PaymentsPanel";
import { RefundSheet } from "@/features/payments/RefundSheet";
import { paidWithMercadoPago } from "@/features/payments/mercado-pago";
import { formatTicketCode, ticketQrPayload } from "@/features/qr-checkin/lib/qr-validation";
import { formatPhone } from "@/features/registrations/lib/player-id";
import {
  DEFAULT_REGISTRATION_FILTERS,
  calculateAge,
  filterRegistrations,
  isActiveRegistration,
  sortRegistrations,
} from "@/features/registrations/lib/table-utils";
import { Ticket, display } from "@/shared/components/ui/brand";
import { Queen } from "@/shared/components/ui/chess-pieces";

const PAGE = 40;
type SortKey = "name" | "recent";
const PAYMENT: Registration["payment_status"][] = ["Pagado", "Pendiente", "Exento", "Reembolsado"];
const ATTENDANCE: Registration["attendance_status"][] = ["Presente", "Pendiente", "Ausente", "Retirado"];
type View = "list" | "payments" | "export";

/**
 * Administración: jugadores (lista, ficha, filtros y corrección de datos), pagos, devoluciones y exportación
 * de la lista filtrada. La asistencia y el cobro en la entrada se manejan en Asistencia.
 */
export function PlayersScreen({
  tournament,
  registrations,
  loading,
  onUpdate,
  onRefresh,
  onCreateTournament,
}: {
  tournament: Tournament | null;
  registrations: Registration[];
  loading: boolean;
  onUpdate: UpdatePlayerFn;
  /** Vuelve a pedir la lista (la devolución en línea la hace el servidor). */
  onRefresh: () => Promise<void>;
  onCreateTournament: () => void;
}) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState<"all" | number>("all");
  const [payment, setPayment] = useState<RegistrationFilterState["paymentStatus"]>("all");
  const [attendance, setAttendance] = useState<RegistrationFilterState["attendanceStatus"]>("all");
  const [sort, setSort] = useState<SortKey>("name");
  const [view, setView] = useState<View>("list");
  const [visible, setVisible] = useState(PAGE);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [editing, setEditing] = useState<Registration | null>(null);
  const [refunding, setRefunding] = useState<Registration | null>(null);
  const [qr, setQr] = useState<{ id: number; url: string } | null>(null);

  const selected = registrations.find((r) => r.id === selectedId) ?? null;
  const categories = tournament?.categories ?? [];
  const categoryName = (r: Registration) =>
    r.category?.name ?? categories.find((c) => c.id === r.category_id)?.name ?? "General";

  const countByCategory = useMemo(() => {
    const m = new Map<number, number>();
    for (const r of registrations) m.set(r.category_id, (m.get(r.category_id) ?? 0) + 1);
    return m;
  }, [registrations]);

  const filtered = useMemo(() => {
    const base = filterRegistrations(registrations, {
      ...DEFAULT_REGISTRATION_FILTERS,
      search,
      categoryId,
      paymentStatus: payment,
      attendanceStatus: attendance,
    });
    return sort === "name"
      ? sortRegistrations(base, "full_name", "asc")
      : sortRegistrations(base, "registered_at", "desc");
  }, [registrations, search, categoryId, payment, attendance, sort]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    const payload = ticketQrPayload(selected);
    void QRCode.toDataURL(payload, { width: 360, margin: 1, color: { dark: "#1F4A24", light: "#FFFFFF" } })
      .then((url) => !cancelled && setQr({ id: selected.id, url }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [selected]);

  if (!tournament) {
    return (
      <EmptyState
        piece={Queen}
        title="Faltan las piezas"
        action={
          <Btn variant="primary" size="lg" full onClick={onCreateTournament}>
            Ir a mi torneo
          </Btn>
        }
      >
        Publica tu torneo y aquí tomará su casilla cada jugador que compre boleto.
      </EmptyState>
    );
  }

  const extraFilters = (payment !== "all" ? 1 : 0) + (attendance !== "all" ? 1 : 0) + (sort !== "name" ? 1 : 0);
  const activeFilters = [
    categoryId !== "all" ? categories.find((c) => c.id === categoryId)?.name : null,
    payment !== "all" ? `Pago: ${payment}` : null,
    attendance !== "all" ? `Asistencia: ${ATTENDANCE_LABEL[attendance]}` : null,
    search ? `“${search}”` : null,
  ].filter(Boolean) as string[];
  const shown = filtered.slice(0, visible);
  const selectedQr = qr && selected && qr.id === selected.id ? qr.url : null;
  const age = selected ? calculateAge(selected.date_of_birth, new Date(tournament.date)) : null;

  return (
    <div>
      <div role="tablist" aria-label="Administración" className="mb-2 grid grid-cols-3 gap-1 rounded-full bg-[#E1EDD8] p-1 lg:max-w-xl">
        {(
          [
            ["list", "Jugadores"],
            ["payments", "Pagos"],
            ["export", "Exportar"],
          ] as [View, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={view === key}
            onClick={() => setView(key)}
            className={`${display} min-h-10 cursor-pointer rounded-full text-sm font-bold transition ${
              view === key ? "bg-[#1F4A24] text-white" : "text-[#1F4A24] hover:bg-white/60"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Buscador y categorías, fijos al desplazarse */}
      {view !== "payments" && (
        <div className="sticky top-0 z-10 -mx-4 space-y-2 bg-linear-to-b from-[#F3F8EF] from-90% to-transparent px-4 pt-2 pb-3 lg:mx-0 lg:px-0">
          <div className="flex gap-2">
            <SearchField
              value={search}
              onChange={(v) => {
                setSearch(v);
                setVisible(PAGE);
              }}
              placeholder="Nombre, CURP o boleto"
            />
            <button
              type="button"
              onClick={() => setToolsOpen(true)}
              aria-label={extraFilters > 0 ? `Filtros, ${extraFilters} activos` : "Filtros"}
              className="relative grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-[#DCE8D4] bg-white text-[#1F4A24] transition hover:border-[#B3D19F] active:scale-95"
            >
              <SlidersHorizontal className="h-5 w-5" />
              {extraFilters > 0 && (
                <span className="absolute -top-1 -right-1 grid h-6 min-w-6 place-items-center rounded-full bg-[#81B64C] px-1 text-[12px] font-bold text-[#14210C]">
                  {extraFilters}
                </span>
              )}
            </button>
          </div>
          <ChipRow>
            {[
              { id: "all" as const, name: "Todos", n: registrations.length },
              ...categories.map((c) => ({ id: c.id, name: c.name, n: countByCategory.get(c.id) ?? 0 })),
            ].map((c) => (
              <Chip
                key={c.id}
                active={categoryId === c.id}
                onClick={() => {
                  setCategoryId(c.id);
                  setVisible(PAGE);
                }}
              >
                {c.name} <span className="ml-1 tabular-nums opacity-70">{c.n}</span>
              </Chip>
            ))}
          </ChipRow>
        </div>
      )}

      {view === "payments" ? (
        <PaymentsPanel tournament={tournament} registrations={registrations} onChanged={onRefresh} />
      ) : view === "export" ? (
        <div className="space-y-3">
          <div className="px-1">
            <h2 className={`${display} text-[17px] font-extrabold`}>
              {filtered.length} {filtered.length === 1 ? "jugador" : "jugadores"} en la lista
            </h2>
            <p className="text-[13px] leading-snug text-[#4A5A4D]">
              {activeFilters.length > 0
                ? `Solo: ${activeFilters.join(", ")}.`
                : "Van todas las piezas. Filtra si solo quieres algunas."}
            </p>
          </div>
          <ExportPanel
            tournament={tournament}
            registrations={filtered}
            note="Elige un formato. Después decides si lo descargas o lo compartes."
          />
        </div>
      ) : loading ? (
        <Skeleton rows={4} className="h-14" />
      ) : filtered.length === 0 ? (
        <Card className="px-5 py-8 text-center text-[15px] text-[#4A5A4D]">
          {registrations.length === 0
            ? "Nadie ha movido todavía. Comparte tu torneo con «Publicar venta»."
            : "Casilla vacía: nadie coincide."}
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <ul className="divide-y divide-[#EAF2E4]">
              {shown.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className="flex w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left transition hover:bg-[#F9FCF7] active:bg-[#EAF2E4] lg:grid lg:grid-cols-[auto_minmax(0,1.6fr)_minmax(0,1fr)_7.5rem_6.5rem_6.5rem_auto] lg:gap-4 lg:px-4"
                  >
                    <Avatar name={r.full_name} active={r.attendance_status === "Presente"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] leading-snug font-bold">{r.full_name}</span>
                      <span className="block truncate text-[13px] text-[#5C6B5F] lg:hidden">
                        {categoryName(r)}
                        {r.city ? `, ${r.city}` : ""}
                      </span>
                      {r.city && <span className="hidden truncate text-[13px] text-[#5C6B5F] lg:block">{r.city}</span>}
                    </span>
                    <span className="hidden truncate text-sm lg:block">{categoryName(r)}</span>
                    <span className="hidden font-mono text-[13px] text-[#5C6B5F] lg:block">{formatTicketCode(r.ticket_code)}</span>
                    <span className="hidden text-[13px] text-[#5C6B5F] lg:block">{ATTENDANCE_LABEL[r.attendance_status]}</span>
                    <span className="shrink-0">
                      <Badge tone={r.payment_status === "Pendiente" ? "wait" : isActiveRegistration(r) ? "ok" : "muted"}>
                        {r.payment_status === "Pendiente" ? "Por pagar" : r.payment_status}
                      </Badge>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[#9DB691]" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <p className="mt-3 text-center text-[13px] text-[#5C6B5F]">
            {shown.length} de {filtered.length} jugadores
          </p>
          {filtered.length > visible && (
            <Btn full className="mt-3" onClick={() => setVisible((v) => v + PAGE)}>
              Ver más
            </Btn>
          )}
        </>
      )}

      {/* ----------------------------- ficha ----------------------------- */}
      <Sheet
        open={Boolean(selected) && !editing && !refunding}
        onClose={() => setSelectedId(null)}
        title={selected?.full_name ?? ""}
        footer={
          selected && (
            <Btn variant="dark" size="lg" full icon={<Pencil className="h-5 w-5" />} onClick={() => setEditing(selected)}>
              Editar datos
            </Btn>
          )
        }
      >
        {selected && (
          <div className="space-y-3">
            <Ticket
              tone="dark"
              stubWidth={120}
              stub={
                <span className="relative block h-[100px] w-[100px] rounded-[18px] bg-white">
                  {selectedQr && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={selectedQr} alt="QR del boleto" className="absolute top-1.5 left-1.5 h-[88px] w-[88px]" />
                  )}
                </span>
              }
            >
              <span className="min-w-0 py-1 pl-2">
                <span className={`${display} block text-lg leading-tight font-bold break-words`}>{categoryName(selected)}</span>
                {age !== null && <span className="mt-1 block text-sm leading-snug text-[#C6DDB8]">{age} años el día del torneo</span>}
                <span className="mt-2 block font-mono text-[15px] font-bold">{formatTicketCode(selected.ticket_code)}</span>
              </span>
            </Ticket>

            {selected.phone && (
              <div className="grid grid-cols-2 gap-3">
                <a href={`tel:${selected.phone}`} className={btnClass("secondary")}>
                  <Phone className="h-5 w-5" />
                  Llamar
                </a>
                <a href={`https://wa.me/52${selected.phone}`} target="_blank" rel="noopener noreferrer" className={btnClass("whatsapp")}>
                  <MessageCircle className="h-5 w-5" />
                  WhatsApp
                </a>
              </div>
            )}

            <DataList
              rows={[
                ["CURP", selected.curp && <span className="font-mono">{selected.curp}</span>],
                ["Celular", selected.phone && formatPhone(selected.phone)],
                ["Correo", selected.email],
                ["Ciudad", selected.city],
                ["Club", selected.club],
                [
                  "Pago",
                  selected.payment_status === "Pendiente"
                    ? `Pendiente, ${formatMoney(Number(selected.payment_amount ?? 0))}`
                    : selected.payment_status,
                ],
                [
                  "Asistencia",
                  selected.attendance_status === "Presente" && selected.checked_in_at
                    ? `Llegó ${new Date(selected.checked_in_at).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}`
                    : ATTENDANCE_LABEL[selected.attendance_status],
                ],
              ]}
            />
            {selected.payment_status === "Pagado" && Number(selected.payment_amount ?? 0) > 0 && (
              <Btn variant="danger" full icon={<Undo2 className="h-[18px] w-[18px]" />} onClick={() => setRefunding(selected)}>
                Devolver dinero
              </Btn>
            )}
          </div>
        )}
      </Sheet>

      {refunding && (
        <RefundSheet
          target={{
            player: refunding.full_name,
            amount: Number(refunding.payment_amount ?? 0),
            online: paidWithMercadoPago(refunding) ? { registration_id: refunding.id } : null,
          }}
          onDoorRefund={async () => (await onUpdate(refunding.id, { payment_status: "Reembolsado" })).error}
          onDone={onRefresh}
          onClose={() => setRefunding(null)}
        />
      )}

      {editing && (
        <EditPlayerSheet
          key={editing.id}
          player={editing}
          categories={categories}
          eventDate={tournament.date}
          onUpdate={onUpdate}
          onClose={() => setEditing(null)}
        />
      )}

      {/* ---------------------------- filtros ---------------------------- */}
      <Sheet
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        title="Filtros"
        footer={
          <div className="flex gap-3">
            <Btn
              size="lg"
              className="flex-1"
              disabled={extraFilters === 0}
              onClick={() => {
                setPayment("all");
                setAttendance("all");
                setSort("name");
              }}
            >
              Limpiar
            </Btn>
            <Btn variant="dark" size="lg" className="flex-1" onClick={() => setToolsOpen(false)}>
              Ver {filtered.length}
            </Btn>
          </div>
        }
      >
        <div className="space-y-4">
          <div role="group" aria-label="Pago">
            <p className={labelClass}>Pago</p>
            <div className="flex flex-wrap gap-2">
              {(["all", ...PAYMENT] as RegistrationFilterState["paymentStatus"][]).map((p) => (
                <Chip key={p} active={payment === p} onClick={() => setPayment(p)}>
                  {p === "all" ? "Todos" : p}
                </Chip>
              ))}
            </div>
          </div>
          <div role="group" aria-label="Asistencia">
            <p className={labelClass}>Asistencia</p>
            <div className="flex flex-wrap gap-2">
              {(["all", ...ATTENDANCE] as RegistrationFilterState["attendanceStatus"][]).map((a) => (
                <Chip key={a} active={attendance === a} onClick={() => setAttendance(a)}>
                  {a === "all" ? "Todos" : ATTENDANCE_LABEL[a]}
                </Chip>
              ))}
            </div>
          </div>
          <div>
            <p className={labelClass}>Ordenar por</p>
            <Segmented
              name="Ordenar"
              value={sort}
              options={["name", "recent"] as SortKey[]}
              labels={{ name: "Nombre", recent: "Más recientes" }}
              onChange={setSort}
            />
          </div>
        </div>
      </Sheet>
    </div>
  );
}
