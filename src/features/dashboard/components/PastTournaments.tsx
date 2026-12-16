"use client";

import { ChevronRight, History } from "lucide-react";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { useEffect, useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { getPastTournaments, getTournamentRegistrations } from "@/features/tournaments/services/tournaments-store";
import { ExportPanel } from "@/features/dashboard/components/ExportPanel";
import { Card, SectionTitle, Sheet, formatMoney } from "@/features/dashboard/components/ui";

function shortDate(iso: string) {
  return new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" });
}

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
    <div className="mt-10 w-full text-left">
      <SectionTitle>Torneos anteriores</SectionTitle>
      <Card className="divide-y divide-[#EAF2E4] p-0">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setOpen(t)}
            className="flex w-full cursor-pointer items-center gap-3 px-4 py-3.5 text-left active:bg-[#F7FBF4]"
          >
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
              <History className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold">{t.name}</span>
              <span className="block text-[13px] text-[#5C6B5F]">
                {shortDate(t.date)} · {t.status === "Cancelado" ? "Cancelado" : "Finalizado"}
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-[#B5C7AC]" />
          </button>
        ))}
      </Card>

      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.name ?? ""}>
        {open && (
          <div className="space-y-5">
            <p className="text-[15px] text-[#5C6B5F]">
              {shortDate(open.date)} · {open.venue || open.modality} · {open.status === "Cancelado" ? "Cancelado" : "Finalizado"}
            </p>
            {stats ? (
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  ["Boletos", String(stats.sold)],
                  ["Llegaron", String(stats.arrived)],
                  ["Cobrado", formatMoney(stats.paid)],
                ].map(([k, v]) => (
                  <div key={k} className="rounded-2xl bg-[#F3F8EF] px-2 py-3">
                    <p className="text-lg font-extrabold">{v}</p>
                    <p className="text-[12px] text-[#5C6B5F]">{k}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="skeleton-shimmer h-[72px] rounded-2xl" />
            )}
            <div>
              <SectionTitle>Exportar lista</SectionTitle>
              {loaded ? <ExportPanel tournament={open} registrations={loaded} /> : <div className="skeleton-shimmer h-40 rounded-2xl" />}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
