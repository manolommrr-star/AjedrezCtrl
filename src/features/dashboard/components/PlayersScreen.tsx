"use client";

import {
  ChevronRight,
  MessageCircle,
  Pencil,
  Phone,
  Search,
  SlidersHorizontal,
  Users,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import type { Registration, RegistrationFilterState, Tournament } from "@/core/types/supabase";
import { formatTicketCode, ticketQrPayload } from "@/features/qr-checkin/lib/qr-validation";
import {
  DEFAULT_REGISTRATION_FILTERS,
  calculateAge,
  filterRegistrations,
  isActiveRegistration,
  sortRegistrations,
} from "@/features/registrations/lib/table-utils";
import { formatPhone } from "@/features/registrations/lib/player-id";
import { EditPlayerSheet, type UpdatePlayerFn } from "@/features/dashboard/components/EditPlayerSheet";
import { ExportPanel } from "@/features/dashboard/components/ExportPanel";
import { PaymentsPanel } from "@/features/payments/PaymentsPanel";
import { ATTENDANCE_LABEL, Btn, Card, Segmented, Sheet, formatMoney, initials, labelClass } from "@/features/dashboard/components/ui";

const PAGE = 40;
type SortKey = "name" | "recent";
const PAYMENT: Registration["payment_status"][] = ["Pagado", "Pendiente", "Exento", "Reembolsado"];
const ATTENDANCE: Registration["attendance_status"][] = ["Presente", "Pendiente", "Ausente", "Retirado"];
type View = "list" | "payments" | "export";

/**
 * Administración: jugadores (lista, ficha, filtros y corrección de datos), pagos y exportación
 * de la lista filtrada. La asistencia y el cobro en la entrada se manejan en Asistencia.
 */
export function PlayersScreen({
  tournament,
  registrations,
  loading,
  onUpdate,
  onCreateTournament,
}: {
  tournament: Tournament | null;
  registrations: Registration[];
  loading: boolean;
  onUpdate: UpdatePlayerFn;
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
      <div className="flex flex-col items-center px-2 pt-12 text-center">
        <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#E6F2DE] text-[#2A6B2E]">
          <Users className="h-8 w-8" />
        </span>
        <h2 className="mt-5 text-xl font-extrabold">Aún no hay jugadores</h2>
        <p className="mt-2 max-w-xs text-[15px] text-[#5C6B5F]">
          Cuando publiques tu torneo, aquí verás a cada jugador que compre su boleto.
        </p>
        <Btn variant="primary" size="lg" className="mt-6 w-full max-w-xs" onClick={onCreateTournament}>
          Ir a mi torneo
        </Btn>
      </div>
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
      <div role="tablist" aria-label="Administración" className="mb-3 grid grid-cols-3 gap-1.5 rounded-2xl bg-white p-1.5 ring-1 ring-[#DCE8D4]">
        {(
          [
            ["list", `Jugadores · ${registrations.length}`],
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
            className={`min-h-11 cursor-pointer rounded-xl text-sm font-bold transition ${
              view === key ? "bg-[#1F4A24] text-white" : "text-[#5C6B5F]"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Buscador + filtros rápidos (fijos al desplazarse) */}
      {view !== "payments" && <div className="sticky top-[var(--dash-header,64px)] z-10 -mx-4 bg-[#F3F8EF]/95 px-4 pt-1 pb-3 backdrop-blur">
        <div className="flex gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar jugador</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-[#7F9384]" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisible(PAGE);
              }}
              placeholder="Nombre, CURP, boleto…"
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
          <button
            type="button"
            onClick={() => setToolsOpen(true)}
            aria-label="Filtros"
            className="relative grid h-12 w-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-[#DCE8D4] bg-white active:bg-[#F3F8EF]"
          >
            <SlidersHorizontal className="h-5 w-5" />
            {extraFilters > 0 && (
              <span className="absolute -top-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-[#81B64C] px-1 text-[11px] font-bold text-[#14210C]">
                {extraFilters}
              </span>
            )}
          </button>
        </div>
        <div className="mt-2.5 flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {[{ id: "all" as const, name: "Todos", n: registrations.length }, ...categories.map((c) => ({ id: c.id, name: c.name, n: countByCategory.get(c.id) ?? 0 }))].map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setCategoryId(c.id);
                setVisible(PAGE);
              }}
              aria-pressed={categoryId === c.id}
              className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-bold whitespace-nowrap transition ${
                categoryId === c.id ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white text-[#2F3D32]"
              }`}
            >
              {c.name} · {c.n}
            </button>
          ))}
        </div>
      </div>}

      {view === "payments" ? (
        <PaymentsPanel tournament={tournament} registrations={registrations} />
      ) : view === "export" ? (
        <div className="space-y-3">
          <Card className="space-y-1.5">
            <p className="text-[15px] font-bold">
              {filtered.length} {filtered.length === 1 ? "jugador" : "jugadores"} en la lista
            </p>
            <p className="text-[13px] text-[#5C6B5F]">
              {activeFilters.length > 0
                ? `Filtros: ${activeFilters.join(" · ")}. Cambia la categoría arriba o toca el botón de filtros.`
                : "Sin filtros: se exporta a todos. Elige una categoría arriba o toca el botón de filtros para acotar."}
            </p>
          </Card>
          <ExportPanel
            tournament={tournament}
            registrations={filtered}
            note="Cada archivo incluye solo a los jugadores que coinciden con los filtros."
          />
        </div>
      ) : loading ? (
        <div className="space-y-2.5" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer h-[72px] rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="py-10 text-center text-[15px] text-[#5C6B5F]">
          {registrations.length === 0
            ? "Todavía nadie compra boleto. Comparte el enlace de tu torneo."
            : "Nadie coincide con la búsqueda o los filtros."}
        </Card>
      ) : (
        <>
          <ul className="overflow-hidden rounded-2xl border border-[#DCE8D4] bg-white">
            {shown.map((r) => {
              const present = r.attendance_status === "Presente";
              const pendingPay = r.payment_status === "Pendiente";
              return (
                <li key={r.id} className="border-b border-[#EAF2E4] last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(r.id)}
                    className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left active:bg-[#F7FBF4]"
                  >
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold ${
                        present ? "bg-[#E6F2DE] text-[#2A6B2E]" : "bg-[#F3F8EF] text-[#5C6B5F]"
                      }`}
                    >
                      {initials(r.full_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold">{r.full_name}</span>
                      <span className="block truncate text-[13px] text-[#5C6B5F]">
                        {categoryName(r)}
                        {r.city ? ` · ${r.city}` : ""}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        pendingPay
                          ? "bg-[#FEF3C7] text-[#92400E]"
                          : isActiveRegistration(r)
                            ? "bg-[#E6F2DE] text-[#2A6B2E]"
                            : "bg-[#EAF2E4] text-[#5C6B5F]"
                      }`}
                    >
                      {pendingPay ? "Por pagar" : r.payment_status}
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#B5C7AC]" />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-center text-[13px] text-[#5C6B5F]">
            {shown.length} de {filtered.length} jugadores
          </p>
          {filtered.length > visible && (
            <Btn full className="mt-3" onClick={() => setVisible((v) => v + PAGE)}>
              Ver más jugadores
            </Btn>
          )}
        </>
      )}

      {/* ----------------------------- ficha ----------------------------- */}
      <Sheet
        open={Boolean(selected) && !editing}
        onClose={() => setSelectedId(null)}
        title={selected?.full_name ?? ""}
        footer={
          selected && (
            <Btn size="lg" full icon={<Pencil className="h-5 w-5" />} onClick={() => setEditing(selected)}>
              Editar datos
            </Btn>
          )
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 rounded-2xl bg-[#1F4A24] p-4 text-white">
              <div className="h-24 w-24 shrink-0 rounded-xl bg-white p-1.5">
                {selectedQr && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={selectedQr} alt="QR del boleto" className="h-full w-full" />
                )}
              </div>
              <div className="min-w-0">
                <p className="font-mono text-lg font-bold tracking-wider">
                  {formatTicketCode(selected.ticket_code)}
                </p>
                <p className="mt-1 text-sm text-[#C6DDB8]">{categoryName(selected)}</p>
                {age !== null && <p className="text-sm text-[#C6DDB8]">{age} años el día del torneo</p>}
              </div>
            </div>

            {selected.phone && (
              <div className="grid grid-cols-2 gap-2.5">
                <a
                  href={`tel:${selected.phone}`}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DCE8D4] bg-white text-[15px] font-bold active:bg-[#F3F8EF]"
                >
                  <Phone className="h-5 w-5" />
                  Llamar
                </a>
                <a
                  href={`https://wa.me/52${selected.phone}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] text-[15px] font-bold text-white active:bg-[#1EB257]"
                >
                  <MessageCircle className="h-5 w-5" />
                  WhatsApp
                </a>
              </div>
            )}

            <dl className="divide-y divide-[#EAF2E4] rounded-2xl border border-[#DCE8D4] text-[15px]">
              {[
                ["CURP", selected.curp],
                ["Celular", selected.phone ? formatPhone(selected.phone) : null],
                ["Correo", selected.email],
                ["Ciudad", selected.city],
                ["Club", selected.club],
                [
                  "Pago",
                  selected.payment_status === "Pendiente"
                    ? `Pendiente · ${formatMoney(Number(selected.payment_amount ?? 0))}`
                    : selected.payment_status,
                ],
                [
                  "Asistencia",
                  selected.attendance_status === "Presente" && selected.checked_in_at
                    ? `Llegó ${new Date(selected.checked_in_at).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" })}`
                    : ATTENDANCE_LABEL[selected.attendance_status],
                ],
              ]
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="shrink-0 text-[#5C6B5F]">{k}</dt>
                    <dd className={`min-w-0 truncate text-right font-semibold ${k === "CURP" ? "font-mono" : ""}`}>{v}</dd>
                  </div>
                ))}
            </dl>

          </div>
        )}
      </Sheet>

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

      {/* ------------------------ filtros y descargas ------------------------ */}
      <Sheet
        open={toolsOpen}
        onClose={() => setToolsOpen(false)}
        title="Filtros"
        footer={
          <div className="flex gap-2.5">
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
        <div className="space-y-5">
          <div>
            <p className={labelClass}>Pago</p>
            <div className="flex flex-wrap gap-2">
              {(["all", ...PAYMENT] as RegistrationFilterState["paymentStatus"][]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPayment(p)}
                  aria-pressed={payment === p}
                  className={`h-10 cursor-pointer rounded-full px-4 text-sm font-bold ${
                    payment === p ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white"
                  }`}
                >
                  {p === "all" ? "Todos" : p}
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className={labelClass}>Asistencia</p>
            <div className="flex flex-wrap gap-2">
              {(["all", ...ATTENDANCE] as RegistrationFilterState["attendanceStatus"][]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAttendance(a)}
                  aria-pressed={attendance === a}
                  className={`h-10 cursor-pointer rounded-full px-4 text-sm font-bold ${
                    attendance === a ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white"
                  }`}
                >
                  {a === "all" ? "Todos" : ATTENDANCE_LABEL[a]}
                </button>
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
