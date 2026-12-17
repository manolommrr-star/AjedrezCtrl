"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertTriangle, ChevronRight, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/core/supabase/client";
import type { Registration, Tournament } from "@/core/types/supabase";
import { Btn, Card, Sheet } from "@/features/dashboard/components/ui";
import { reviewPayment } from "@/features/payments/mercado-pago";
import {
  PAYMENT_STATES,
  formatPesos,
  summarizePayments,
  type OnlinePayment,
  type PaymentState,
} from "@/features/payments/payment-summary";

const TONES = {
  ok: "bg-[#E6F2DE] text-[#2A6B2E]",
  wait: "bg-[#FEF3C7] text-[#92400E]",
  alert: "bg-[#FEE2E2] text-[#B91C1C]",
  muted: "bg-[#EAF2E4] text-[#5C6B5F]",
};
type Filter = "all" | PaymentState;
const FILTERS: Filter[] = ["all", "approved", "waiting", "refund_due", "refunded", "abandoned"];

const when = (value: string) =>
  new Date(value).toLocaleString("es-MX", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Administración → Pagos: lo cobrado en línea y en la entrada, y el estado de cada cobro de Mercado Pago. */
export function PaymentsPanel({ tournament, registrations }: { tournament: Tournament; registrations: Registration[] }) {
  const db = createClient() as unknown as SupabaseClient;
  const [payments, setPayments] = useState<OnlinePayment[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewNote, setReviewNote] = useState("");

  const load = useCallback(async () => {
    const { data, error: err } = await db.rpc("my_tournament_payments", { p_tournament_id: tournament.id });
    setError(err ? "No pudimos consultar los pagos. Inténtalo otra vez." : "");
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
    setReviewNote(err ?? "Estado actualizado con Mercado Pago.");
    setReviewing(false);
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <Card>
          <p className="text-[13px] font-semibold text-[#5C6B5F]">En línea</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatPesos(totals.online)}</p>
          <p className="mt-0.5 text-[13px] text-[#5C6B5F]">Antes de comisiones</p>
        </Card>
        <Card>
          <p className="text-[13px] font-semibold text-[#5C6B5F]">En la entrada</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatPesos(totals.door)}</p>
          <p className="mt-0.5 text-[13px] text-[#5C6B5F]">Falta cobrar {formatPesos(totals.doorPending)}</p>
        </Card>
      </div>

      {refundsDue > 0 && (
        <div role="alert" className="flex gap-3 rounded-2xl bg-[#FEE2E2] px-4 py-3 text-[14px] text-[#B91C1C]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>
            <strong>{refundsDue === 1 ? "Hay 1 devolución pendiente." : `Hay ${refundsDue} devoluciones pendientes.`}</strong>{" "}
            Se reintenta sola. Revisa que tu cuenta de Mercado Pago tenga saldo.
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 px-1 pt-1">
        <h2 className="text-[13px] font-bold tracking-wide text-[#5C6B5F] uppercase">Cobros en línea</h2>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            void load();
          }}
          disabled={loading}
          className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 text-sm font-bold text-[#2A6B2E] disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Actualizar
        </button>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-[14px] font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {list.length > 0 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
          {FILTERS.filter((f) => f === "all" || f === filter || count(f) > 0).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-sm font-bold whitespace-nowrap transition ${
                filter === f ? "bg-[#1F4A24] text-white" : "border border-[#DCE8D4] bg-white text-[#2F3D32]"
              }`}
            >
              {f === "all" ? "Todos" : PAYMENT_STATES[f].label} · {count(f)}
            </button>
          ))}
        </div>
      )}

      {payments === null ? (
        !error && (
          <div className="space-y-2.5" aria-busy="true">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-shimmer h-[72px] rounded-2xl" />
            ))}
          </div>
        )
      ) : shown.length === 0 ? (
        <Card className="py-10 text-center text-[15px] text-[#5C6B5F]">
          {list.length > 0
            ? "No hay cobros con este estado."
            : tournament.online_payment
              ? "Todavía nadie abre un pago en línea."
              : "El cobro en línea está apagado. Actívalo en Ajustes."}
        </Card>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-[#DCE8D4] bg-white">
          {shown.map((p) => {
            const state = PAYMENT_STATES[p.state];
            return (
              <li key={p.id} className="border-b border-[#EAF2E4] last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    setReviewNote("");
                    setSelectedId(p.id);
                  }}
                  className="flex w-full cursor-pointer items-center gap-3 px-4 py-3 text-left active:bg-[#F7FBF4]"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold">{p.player_name ?? "Jugador"}</span>
                    <span className="block truncate text-[13px] text-[#5C6B5F]">{when(p.created_at)}</span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[15px] font-bold tabular-nums">{formatPesos(Number(p.amount))}</span>
                    <span className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${TONES[state.tone]}`}>
                      {state.label}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#B5C7AC]" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet
        open={Boolean(selected)}
        onClose={() => setSelectedId(null)}
        title={selected?.player_name ?? "Cobro"}
        footer={
          selected && (
            <Btn size="lg" full loading={reviewing} icon={<RefreshCw className="h-5 w-5" />} onClick={() => void review()}>
              Revisar en Mercado Pago
            </Btn>
          )
        }
      >
        {selected && (
          <div className="space-y-4">
            <div>
              <p className="text-3xl font-extrabold tabular-nums">{formatPesos(Number(selected.amount))}</p>
              <span
                className={`mt-2 inline-block rounded-full px-2.5 py-1 text-[13px] font-bold ${TONES[PAYMENT_STATES[selected.state].tone]}`}
              >
                {PAYMENT_STATES[selected.state].label}
              </span>
              <p className="mt-2 text-[15px] leading-relaxed text-[#5C6B5F]">{PAYMENT_STATES[selected.state].help}</p>
            </div>
            <dl className="divide-y divide-[#EAF2E4] rounded-2xl border border-[#DCE8D4] text-[15px]">
              {(
                [
                  ["Cobro abierto", when(selected.created_at)],
                  ["Último cambio", selected.state === "waiting" || selected.state === "abandoned" ? null : when(selected.updated_at)],
                  ["Última revisión", selected.checked_at ? when(selected.checked_at) : null],
                  ["Operación", selected.operation],
                ] as [string, string | null][]
              )
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="shrink-0 text-[#5C6B5F]">{k}</dt>
                    <dd className="min-w-0 text-right font-semibold break-all tabular-nums">{v}</dd>
                  </div>
                ))}
            </dl>
            {reviewNote && (
              <p role="status" className="rounded-xl bg-[#F3F8EF] px-4 py-3 text-[14px] text-[#2F3D32]">
                {reviewNote}
              </p>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
