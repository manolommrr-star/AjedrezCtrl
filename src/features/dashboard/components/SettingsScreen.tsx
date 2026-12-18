"use client";

import { BarChart3, LogOut, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import type { Registration, Tournament } from "@/core/types/supabase";
import { MercadoPagoCard } from "@/features/payments/MercadoPagoCard";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { Avatar, Btn, Card, Disc, Progress, SectionTitle, formatMoney } from "@/features/dashboard/components/ui";
import { display } from "@/shared/components/ui/brand";

const DAYS = 14;

function dayKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Ventas por día de los últimos 14 días (una serie: barras con tooltip y tabla accesible). */
function SalesByDay({ registrations }: { registrations: Registration[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const days = useMemo(() => {
    const today = new Date();
    const list = Array.from({ length: DAYS }, (_, i) => {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (DAYS - 1 - i));
      return { date: d, key: dayKey(d), count: 0 };
    });
    const idx = new Map(list.map((d, i) => [d.key, i]));
    for (const r of registrations) {
      const i = idx.get(dayKey(new Date(r.registered_at)));
      if (i !== undefined) list[i].count += 1;
    }
    return list;
  }, [registrations]);

  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((a, d) => a + d.count, 0);
  const label = (d: Date) => d.toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
  const active = hover !== null ? days[hover] : null;

  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className={`${display} text-base font-bold`}>Ventas por día</h3>
        <p className="shrink-0 text-[13px] text-[#5C6B5F]">
          <strong className="text-[#1C2B1F]">{total}</strong> en {DAYS} días
        </p>
      </div>
      <p className="mt-0.5 h-5 text-[13px] text-[#2F3D32]" aria-live="polite">
        {active ? (
          <>
            <span className="font-bold">{active.count}</span> {active.count === 1 ? "boleto" : "boletos"}, {label(active.date)}
          </>
        ) : (
          <span className="text-[#5C6B5F]">Toca una barra</span>
        )}
      </p>
      <div className="mt-2 flex h-20 items-end gap-[3px] border-b-2 border-[#DCE8D4]" aria-hidden>
        {days.map((d, i) => (
          <button
            key={d.key}
            type="button"
            tabIndex={-1}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            onClick={() => setHover(i)}
            className="flex h-full flex-1 cursor-pointer items-end"
          >
            <span
              className={`block w-full rounded-t-[6px] transition-colors ${
                hover === i ? "bg-[#1F4A24]" : "bg-[#81B64C]"
              }`}
              style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#5C6B5F]" aria-hidden>
        <span>{label(days[0].date)}</span>
        <span>Hoy</span>
      </div>
      <div className="sr-only"><table>
        <caption>Boletos vendidos por día, últimos {DAYS} días</caption>
        <thead>
          <tr>
            <th>Día</th>
            <th>Boletos</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={d.key}>
              <td>{label(d.date)}</td>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table></div>
    </Card>
  );
}

function Metrics({ tournament, registrations }: { tournament: Tournament; registrations: Registration[] }) {
  const m = useMemo(() => {
    const categories = tournament.categories ?? [];
    const capacity = categories.reduce((a, c) => a + (c.spots_total || 0), 0);
    let paid = 0;
    let owed = 0;
    let arrived = 0;
    let sold = 0;
    const byCat = new Map<number, number>();
    for (const r of registrations) {
      const amount = Number(r.payment_amount ?? 0);
      if (r.payment_status === "Pagado") paid += amount;
      if (!isActiveRegistration(r)) continue;
      sold += 1;
      if (r.payment_status === "Pendiente") owed += amount;
      if (r.attendance_status === "Presente") arrived += 1;
      byCat.set(r.category_id, (byCat.get(r.category_id) ?? 0) + 1);
    }
    return {
      sold,
      capacity,
      paid,
      owed,
      arrived,
      arrivedPct: sold ? Math.round((arrived / sold) * 100) : 0,
      occupancy: capacity ? Math.round((sold / capacity) * 100) : 0,
      categories: categories.map((c) => ({ ...c, sold: byCat.get(c.id) ?? 0 })),
    };
  }, [tournament.categories, registrations]);

  const tiles: [string, string, string | null, string?][] = [
    ["Vendidos", `${m.sold} / ${m.capacity}`, `${m.occupancy}% del cupo`],
    ["Cobrado", formatMoney(m.paid), null, "text-[#2A6B2E]"],
    ["Por cobrar", formatMoney(m.owed), m.owed > 0 ? (tournament.online_payment ? "Boletos sin pagar" : "En la entrada") : "Cuentas en tablas", m.owed > 0 ? "text-[#92400E]" : undefined],
    ["Llegaron", `${m.arrived}`, `${m.arrivedPct}% de los inscritos`],
  ];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {tiles.map(([k, v, sub, tone]) => (
          <Card key={k} className="px-4 py-3">
            <p className="text-[13px] font-bold text-[#4A5A4D]">{k}</p>
            <p className={`${display} mt-0.5 text-[22px] leading-none font-extrabold tabular-nums ${tone ?? ""}`}>{v}</p>
            {sub && <p className="mt-1 text-xs leading-snug text-[#5C6B5F]">{sub}</p>}
          </Card>
        ))}
      </div>

      <SalesByDay registrations={registrations} />

      <Card className="space-y-2 p-4">
        <h3 className={`${display} text-base font-bold`}>Ventas por categoría</h3>
        {m.categories.map((c) => {
          const total = c.spots_total || 0;
          return (
            <div key={c.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_3.75rem] items-center gap-3 text-[13px]">
              <span className="truncate font-bold">{c.name}</span>
              <Progress value={c.sold} max={total} />
              <span className="text-right text-[#4A5A4D] tabular-nums">
                {c.sold} de {total}
              </span>
            </div>
          );
        })}
      </Card>
    </div>
  );
}

/** Ajustes: métricas del torneo activo, cobros con Mercado Pago y cuenta. */
export function SettingsScreen({
  user,
  tournament,
  registrations,
  onTournamentChanged,
  onSignOut,
}: {
  user: { name: string; email: string };
  tournament: Tournament | null;
  registrations: Registration[];
  onTournamentChanged: () => Promise<void> | void;
  onSignOut: () => Promise<void> | void;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const published = tournament?.status === "Publicado";

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-6 lg:items-start">
      <section className="min-w-0">
        <SectionTitle>Cómo va la partida</SectionTitle>
        {tournament && published ? (
          <Metrics tournament={tournament} registrations={registrations} />
        ) : (
          <Card className="flex items-center gap-3 p-4">
            <Disc>
              <BarChart3 />
            </Disc>
            <p className="text-sm leading-snug text-[#4A5A4D]">
              Publica tu torneo y aquí seguirás ventas, cobros y llegadas, jugada por jugada.
            </p>
          </Card>
        )}
      </section>

      <div className="min-w-0 space-y-4">
        <section>
          <SectionTitle>Mercado Pago</SectionTitle>
          <MercadoPagoCard tournament={tournament} onChanged={onTournamentChanged} />
        </section>

        <section>
          <SectionTitle>Cuenta</SectionTitle>
          <Card className="space-y-3 p-4">
            <div className="flex items-center gap-3">
              <Avatar name={user.name} active />
              <span className="min-w-0">
                <span className={`${display} block truncate text-base leading-tight font-bold`}>{user.name}</span>
                <span className="block truncate text-[13px] text-[#5C6B5F]">{user.email}</span>
              </span>
            </div>
            <p className="flex items-start gap-2.5 text-[13px] leading-snug text-[#5C6B5F]">
              <ShieldCheck className="h-5 w-5 shrink-0 text-[#2A6B2E]" />
              Este lado del tablero es solo tuyo: los compradores nunca ven el panel.
            </p>
            <Btn
              variant="danger"
              size="lg"
              full
              loading={signingOut}
              icon={<LogOut className="h-5 w-5" />}
              onClick={async () => {
                setSigningOut(true);
                try {
                  await onSignOut();
                } finally {
                  setSigningOut(false);
                }
              }}
            >
              Cerrar sesión
            </Btn>
          </Card>
        </section>
      </div>
    </div>
  );
}
