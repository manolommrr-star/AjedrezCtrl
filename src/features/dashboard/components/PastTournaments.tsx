"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { ExportPanel } from "@/features/dashboard/components/ExportPanel";
import { Btn, SectionTitle, Sheet, Skeleton, formatMoney } from "@/features/dashboard/components/ui";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { getPastTournaments, getTournamentRegistrations } from "@/features/tournaments/services/tournaments-store";
import { RetryNotice } from "@/features/dashboard/components/RetryNotice";
import { Ticket, display } from "@/shared/components/ui/brand";

const datePart = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("es-MX", options);

/** Torneos finalizados (solo consulta) y archivados, que además se pueden recuperar. */
export function PastTournaments({ userId, onRestore }: { userId: string; onRestore: (id: number) => Promise<boolean> }) {
  const [list, setList] = useState<Tournament[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [regsError, setRegsError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [open, setOpen] = useState<Tournament | null>(null);
  const [regs, setRegs] = useState<{ id: number; data: Registration[] } | null>(null);

  const load = useCallback(
    () =>
      getPastTournaments(userId).then((res) => {
        setError(res.error);
        if (res.data) setList(res.data);
      }),
    [userId]
  );
  useEffect(() => void load(), [load]);

  const loadRegs = useCallback(
    (id: number) =>
      getTournamentRegistrations(id).then((res) => {
        setRegsError(res.error);
        if (res.data) setRegs({ id, data: res.data });
      }),
    []
  );
  useEffect(() => {
    if (open) void loadRegs(open.id);
  }, [open, loadRegs]);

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

  if (error && !list) return <RetryNotice className="mt-8" message={error} onRetry={load} />;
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
                tone={t.status === "Archivado" ? "muted" : "light"}
                stub={
                  <>
                    <span className={`${display} text-[22px] leading-none font-extrabold`}>{datePart(t.date, { day: "numeric" })}</span>
                    <span className="mt-0.5 text-[11px] font-bold">{datePart(t.date, { month: "short", year: "numeric" })}</span>
                  </>
                }
              >
                <span className="min-w-0 pl-2">
                  <span className={`${display} line-clamp-2 text-base leading-tight font-bold`}>{t.name}</span>
                  <span className="mt-0.5 block text-[13px] text-[#4A5A4D]">{t.status}</span>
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
              {[datePart(open.date, { day: "numeric", month: "long", year: "numeric" }), open.venue || open.modality, open.status].join(", ")}
            </p>
            {open.status === "Archivado" && (
              <Btn
                variant="primary"
                full
                loading={restoring}
                icon={<RotateCcw className="h-5 w-5" />}
                onClick={async () => {
                  setRestoring(true);
                  if (!(await onRestore(open.id))) setRestoring(false);
                }}
              >
                Recuperar como borrador
              </Btn>
            )}
            {regsError && !loaded && <RetryNotice message={regsError} onRetry={() => loadRegs(open.id)} />}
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
