"use client";

import { BarChart3, CreditCard, ExternalLink, LogOut, Mail, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { absoluteUrl, tournamentPath } from "@/core/lib/routes";
import type { Registration, Tournament } from "@/core/types/supabase";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { Btn, Card, Progress, SectionTitle, formatMoney, initials } from "@/features/dashboard/components/ui";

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
        <p className="text-[15px] font-bold">Ventas por día</p>
        <p className="shrink-0 text-[13px] text-[#5C6B5F]">Últimos {DAYS} días · {total}</p>
      </div>
      <p className="mt-0.5 h-5 text-[13px] text-[#2F3D32]" aria-live="polite">
        {active ? (
          <>
            <span className="font-bold">{active.count}</span> {active.count === 1 ? "boleto" : "boletos"} · {label(active.date)}
          </>
        ) : (
          <span className="text-[#5C6B5F]">Toca una barra para ver el día</span>
        )}
      </p>
      <div className="mt-2 flex h-32 items-end gap-[2px] border-b border-[#C9DABD]" aria-hidden>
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
              className={`block w-full rounded-t-[4px] transition-colors ${
                hover === i ? "bg-[#2A6B2E]" : "bg-[#81B64C]"
              }`}
              style={{ height: d.count ? `${Math.max(4, (d.count / max) * 100)}%` : 0 }}
            />
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-[#5C6B5F]" aria-hidden>
        <span>{label(days[0].date)}</span>
        <span>Hoy</span>
      </div>
      <table className="sr-only">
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
      </table>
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
    ["Por cobrar", formatMoney(m.owed), m.owed > 0 ? "En la entrada" : "Nada pendiente", m.owed > 0 ? "text-[#92400E]" : undefined],
    ["Llegaron", `${m.arrived}`, `${m.arrivedPct}% de los inscritos`],
  ];

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {tiles.map(([k, v, sub, tone]) => (
          <div key={k} className="rounded-2xl border border-[#DCE8D4] bg-white p-4">
            <p className="text-[13px] font-semibold text-[#5C6B5F]">{k}</p>
            <p className={`mt-1 text-2xl font-extrabold tracking-tight ${tone ?? ""}`}>{v}</p>
            {sub && <p className="text-[12px] text-[#5C6B5F]">{sub}</p>}
          </div>
        ))}
      </div>

      <SalesByDay registrations={registrations} />

      <Card className="divide-y divide-[#EAF2E4] p-0">
        <p className="px-4 pt-3.5 pb-2 text-[15px] font-bold">Ventas por categoría</p>
        {m.categories.map((c) => {
          const total = c.spots_total || 0;
          return (
            <div key={c.id} className="px-4 py-3">
              <div className="flex items-baseline justify-between gap-3 text-[14px]">
                <span className="min-w-0 truncate font-semibold">{c.name}</span>
                <span className="shrink-0 text-[#2F3D32]">
                  {c.sold} de {total} · {formatMoney(c.price_mxn)}
                </span>
              </div>
              <div className="mt-1.5">
                <Progress value={c.sold} max={total} />
              </div>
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
  onSignOut,
}: {
  user: { name: string; email: string };
  tournament: Tournament | null;
  registrations: Registration[];
  onSignOut: () => Promise<void> | void;
}) {
  const [signingOut, setSigningOut] = useState(false);
  const published = tournament?.status === "Publicado";

  return (
    <div className="space-y-6">
      <div>
        <SectionTitle>Métricas</SectionTitle>
        {tournament && published ? (
          <Metrics tournament={tournament} registrations={registrations} />
        ) : (
          <Card className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
              <BarChart3 className="h-5 w-5" />
            </span>
            <p className="text-[14px] leading-snug text-[#5C6B5F]">
              Cuando publiques tu torneo, aquí verás ventas por día, lo cobrado, lo que falta por cobrar y la asistencia.
            </p>
          </Card>
        )}
      </div>

      <div>
        <SectionTitle>Mercado Pago</SectionTitle>
        <Card className="space-y-3">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
              <CreditCard className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[15px] font-bold">
                Cobro en línea
                <span className="rounded-full bg-[#F3F8EF] px-2 py-0.5 text-[11px] font-bold text-[#5C6B5F]">Próximamente</span>
              </p>
              <p className="mt-0.5 text-[13px] leading-relaxed text-[#5C6B5F]">
                Conecta tu cuenta para que los jugadores paguen al comprar su boleto. Mientras tanto, los boletos se apartan sin
                cobro y el pago se registra en la entrada (Asistencia → toca al jugador).
              </p>
            </div>
          </div>
          <Btn full disabled icon={<CreditCard className="h-5 w-5" />}>
            Conectar Mercado Pago
          </Btn>
        </Card>
      </div>

      <div>
        <SectionTitle>Cuenta</SectionTitle>
        <Card className="space-y-4">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#81B64C] font-bold text-[#14210C]">
              {initials(user.name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-[17px] font-bold">{user.name}</span>
              <span className="flex items-center gap-1.5 truncate text-sm text-[#5C6B5F]">
                <Mail className="h-4 w-4 shrink-0" />
                {user.email}
              </span>
            </span>
          </div>
          {tournament && (
            <div className="flex items-center gap-3 rounded-xl bg-[#F3F8EF] px-3.5 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-[12px] font-semibold text-[#5C6B5F]">Página de compra</p>
                <p className="truncate font-mono text-[13px] text-[#2F3D32]">{tournamentPath(tournament.slug)}</p>
              </div>
              {published ? (
                <a
                  href={absoluteUrl(tournamentPath(tournament.slug))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#DCE8D4] bg-white px-3 text-sm font-bold active:bg-[#F3F8EF]"
                >
                  Abrir
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : (
                <span className="shrink-0 rounded-full bg-white px-3 py-1 text-[12px] font-bold text-[#5C6B5F]">Sin publicar</span>
              )}
            </div>
          )}
          <p className="flex items-start gap-2 text-[13px] leading-relaxed text-[#5C6B5F]">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#2A6B2E]" />
            Esta cuenta es solo para organizar. Los compradores entran con su correo y nunca ven este panel.
          </p>
        </Card>
      </div>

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
    </div>
  );
}
