"use client";

import { useEffect, useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { ExportPanel } from "@/features/dashboard/components/ExportPanel";
import { SectionTitle, Sheet, Skeleton, formatMoney } from "@/features/dashboard/components/ui";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { getPastTournaments, getTournamentRegistrations } from "@/features/tournaments/services/tournaments-store";
import { Ticket, display } from "@/shared/components/ui/brand";

const datePart = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("es-MX", options);
const statusText = (t: Tournament) => (t.status === "Cancelado" ? "Cancelado" : "Finalizado");

/** Torneos finalizados o cancelados: solo consulta y exportación. */
export function PastTournaments({ userId }: { userId: string }) {
  const [list, setList] = useState<Tournament[] | null>(null);
  const [open, setOpen] = useState<Tournament | null>(null);
  const [regs, setRegs] = useState<{ id: number; data: Registration[] } | null>(null);

  useEffect(() => {
    let alive = true;
    void getPastTournaments(userId).then(({ data }) => alive && setList(data));
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void getTournamentRegistrations(open.id).then(({ data }) => alive && setRegs({ id: open.id, data: data ?? [] }));
    return () => {
      alive = false;
    };
  }, [open]);

  const loaded = open && regs?.id === open.id ? regs.data : null;
  const stats = useMemo(() => {
    if (!loaded) return null;
    let arrived = 0;
    let paid = 0;
    let sold = 0;
    for (const r of loaded) {
      if (isActiveRegistration(r)) sold += 1;
      if (r.attendance_status === "Presente") arrived += 1;
      if (r.payment_status === "Pagado") paid += Number(r.payment_amount ?? 0);
    }
    return { sold, arrived, paid };
  }, [loaded]);

  if (!list || list.length === 0) return null;

  return (
    <section className="mt-8">
      <SectionTitle>Torneos anteriores</SectionTitle>
      <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
        {list.map((t) => (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => setOpen(t)}
              className="ticket-shadow block w-full cursor-pointer rounded-[22px] text-left transition duration-200 outline-offset-4 outline-[#2A6B2E] hover:-translate-y-0.5 active:scale-[0.975]"
            >
              <Ticket
                compact
                tone={t.status === "Cancelado" ? "muted" : "light"}
                stub={
                  <>
                    <span className={`${display} text-[22px] leading-none font-extrabold`}>{datePart(t.date, { day: "numeric" })}</span>
                    <span className="mt-0.5 text-[11px] font-bold">{datePart(t.date, { month: "short", year: "numeric" })}</span>
                  </>
                }
              >
                <span className="min-w-0 pl-2">
                  <span className={`${display} line-clamp-2 text-base leading-tight font-bold`}>{t.name}</span>
                  <span className="mt-0.5 block text-[13px] text-[#4A5A4D]">{statusText(t)}</span>
                </span>
              </Ticket>
            </button>
          </li>
        ))}
      </ul>

      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.name ?? ""}>
        {open && (
          <div className="space-y-4">
            <p className="text-[15px] text-[#4A5A4D]">
              {[datePart(open.date, { day: "numeric", month: "long", year: "numeric" }), open.venue || open.modality, statusText(open)].join(", ")}
            </p>
            {stats ? (
              <dl className="grid grid-cols-3 gap-2 text-center">
                {[
                  ["Boletos", String(stats.sold)],
                  ["Llegaron", String(stats.arrived)],
                  ["Cobrado", formatMoney(stats.paid)],
                ].map(([k, v]) => (
                  <div key={k} className="flex flex-col-reverse rounded-[20px] bg-[#F3F8EF] px-2 py-2.5">
                    <dt className="text-[13px] text-[#4A5A4D]">{k}</dt>
                    <dd className={`${display} text-xl font-extrabold`}>{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <Skeleton rows={1} className="h-16" />
            )}
            <div>
              <SectionTitle>Exportar lista</SectionTitle>
              {loaded ? <ExportPanel tournament={open} registrations={loaded} /> : <Skeleton rows={2} className="h-[62px]" />}
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
