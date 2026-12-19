"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronRight, RefreshCw, Undo2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { errorMessage } from "@/core/lib/errors";
import { createClient } from "@/core/supabase/client";
import type { Registration, Tournament } from "@/core/types/supabase";
import { Badge, Btn, Card, Chip, ChipRow, DataList, Notice, SectionTitle, Sheet, Skeleton } from "@/features/dashboard/components/ui";
import { reviewPayment } from "@/features/payments/mercado-pago";
import { RefundSheet } from "@/features/payments/RefundSheet";
import {
  PAYMENT_STATES,
  formatPesos,
  summarizePayments,
  type OnlinePayment,
  type PaymentState,
} from "@/features/payments/payment-summary";
import { display } from "@/shared/components/ui/brand";

type Filter = "all" | PaymentState;
const FILTERS: Filter[] = ["all", "approved", "waiting", "refund_due", "refunded", "abandoned"];

const when = (value: string) =>
  new Date(value).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Administración → Pagos: lo cobrado en línea y en la entrada, y el estado de cada cobro de Mercado Pago. */
export function PaymentsPanel({
  tournament,
  registrations,
  onChanged,
}: {
  tournament: Tournament;
  registrations: Registration[];
  /** Una devolución cambió los boletos. */
  onChanged: () => Promise<void>;
}) {
  const db = createClient() as unknown as SupabaseClient;
  const [payments, setPayments] = useState<OnlinePayment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<OnlinePayment | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewNote, setReviewNote] = useState("");

  const load = useCallback(async () => {
    const { data, error: err } = await db.rpc("my_tournament_payments", { p_tournament_id: tournament.id });
    setError(err ? errorMessage(err, "No pudimos traer los pagos. Inténtalo otra vez.") : "");
    if (!err) setPayments((data as OnlinePayment[] | null) ?? []);
    setLoading(false);
  }, [db, tournament.id]);

  // Se actualiza al abrir, cuando cambia un boleto (panel en vivo) y cada 30 segundos.
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const every = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(every);
    };
  }, [load, registrations]);

  const list = useMemo(() => payments ?? [], [payments]);
  const totals = useMemo(() => summarizePayments(list, registrations), [list, registrations]);
  const count = (f: Filter) => (f === "all" ? list.length : list.filter((p) => p.state === f).length);
  const shown = filter === "all" ? list : list.filter((p) => p.state === filter);
  const selected = list.find((p) => p.id === selectedId) ?? null;
  const refundsDue = count("refund_due");

  const review = async () => {
    if (!selected) return;
    setReviewing(true);
    setReviewNote("");
    const { error: err } = await reviewPayment(db, selected.id);
    await load();
    setReviewNote(err ?? "Revisado con Mercado Pago: estado al día.");
    setReviewing(false);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 lg:max-w-xl">
        <Card className="px-4 py-3">
          <p className="text-[13px] font-bold text-[#4A5A4D]">En línea</p>
          <p className={`${display} text-[22px] leading-tight font-extrabold tabular-nums`}>{formatPesos(totals.online)}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-[#5C6B5F]">Antes de comisiones</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-[13px] font-bold text-[#4A5A4D]">En la entrada</p>
          <p className={`${display} text-[22px] leading-tight font-extrabold tabular-nums`}>{formatPesos(totals.door)}</p>
          <p className="mt-0.5 text-[13px] leading-snug text-[#5C6B5F]">Falta cobrar {formatPesos(totals.doorPending)}</p>
        </Card>
      </div>
      {totals.refunded > 0 && <p className="px-1 text-[13px] text-[#4A5A4D]">Devuelto a jugadores: <strong>{formatPesos(totals.refunded)}</strong></p>}

      {refundsDue > 0 && (
        <Notice tone="alert">
          {refundsDue === 1 ? "Hay 1 devolución pendiente." : `Hay ${refundsDue} devoluciones pendientes.`} Revisa que tengas saldo en Mercado Pago: se reintenta cada 6 horas, o ábrela y devuélvela ahora.
        </Notice>
      )}

      <div>
        <SectionTitle
          action={
            <Btn
              size="sm"
              variant="ghost"
              disabled={loading}
              icon={<RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />}
              onClick={() => {
                setLoading(true);
                void load();
              }}
            >
              Actualizar
            </Btn>
          }
        >
          Cobros en línea
        </SectionTitle>
        {error && <Notice tone="alert">{error}</Notice>}
        {list.length > 0 && (
          <ChipRow>
            {FILTERS.filter((f) => f === "all" || f === filter || count(f) > 0).map((f) => (
              <Chip key={f} active={filter === f} onClick={() => setFilter(f)}>
                {f === "all" ? "Todos" : PAYMENT_STATES[f].label} <span className="ml-1 tabular-nums opacity-70">{count(f)}</span>
              </Chip>
            ))}
          </ChipRow>
        )}
      </div>

      {payments === null ? (
        !error && <Skeleton rows={3} className="h-14" />
      ) : shown.length === 0 ? (
        <Card className="px-5 py-8 text-center text-[15px] text-[#4A5A4D]">
          {list.length > 0
            ? "Casilla vacía: ningún cobro así."
            : tournament.online_payment
              ? "Nadie ha movido todavía: sin pagos en línea."
              : "Cobro en línea apagado. Actívalo en Ajustes."}
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <ul className="divide-y divide-[#EAF2E4]">
            {shown.map((p) => {
              const state = PAYMENT_STATES[p.state];
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setReviewNote("");
                      setSelectedId(p.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left transition hover:bg-[#F9FCF7] active:bg-[#EAF2E4]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] leading-snug font-bold">{p.player_name ?? "Jugador"}</span>
                      <span className="block truncate text-[13px] text-[#5C6B5F]">{when(p.created_at)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className={`${display} text-[15px] leading-none font-bold tabular-nums`}>{formatPesos(Number(p.amount))}</span>
                      <Badge tone={state.tone}>{state.label}</Badge>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-[#9DB691]" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Sheet
        open={Boolean(selected) && !refunding}
        onClose={() => setSelectedId(null)}
        title={selected?.player_name ?? "Cobro"}
        footer={
          selected && (
            <div className="space-y-2">
              {(selected.state === "approved" || selected.state === "refund_due") && (
                <Btn variant="danger" size="lg" full icon={<Undo2 className="h-5 w-5" />} disabled={reviewing} onClick={() => setRefunding(selected)}>
                  Devolver dinero
                </Btn>
              )}
              <Btn variant="dark" size="lg" full loading={reviewing} icon={<RefreshCw className="h-5 w-5" />} onClick={() => void review()}>
                Revisar en Mercado Pago
              </Btn>
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <div>
              <p className={`${display} mb-2 text-[34px] leading-none font-extrabold tabular-nums`}>{formatPesos(Number(selected.amount))}</p>
              <Badge tone={PAYMENT_STATES[selected.state].tone}>{PAYMENT_STATES[selected.state].label}</Badge>
              <p className="mt-2.5 text-[15px] leading-relaxed text-[#4A5A4D]">{PAYMENT_STATES[selected.state].help}</p>
            </div>
            <DataList
              rows={[
                ["Cobro abierto", when(selected.created_at)],
                ["Último cambio", selected.state === "waiting" || selected.state === "abandoned" ? null : when(selected.updated_at)],
                ["Última revisión", selected.checked_at ? when(selected.checked_at) : null],
                ["Operación", selected.operation],
              ]}
            />
            {reviewNote && (
              <Notice tone="muted">{reviewNote}</Notice>
            )}
          </div>
        )}
      </Sheet>
      {refunding && (
        <RefundSheet
          target={{ player: refunding.player_name ?? "Jugador", amount: Number(refunding.amount), online: { payment_id: refunding.id } }}
          onDone={async () => {
            await Promise.all([load(), onChanged()]);
          }}
          onClose={() => setRefunding(null)}
        />
      )}
    </div>
  );
}
