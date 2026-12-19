"use client";

import {
  Archive,
  Calendar,
  Check,
  ClipboardCheck,
  Clock,
  Copy,
  ExternalLink,
  FileCode,
  Flag,
  MapPin,
  Megaphone,
  MessageCircle,
  Pause,
  Pencil,
  Play,
  Plus,
  QrCode,
  Rocket,
  Share2,
  Trophy,
  Users,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { absoluteUrl, tournamentPath } from "@/core/lib/routes";
import type { Registration, Tournament } from "@/core/types/supabase";
import { FileActions, useExport } from "@/features/dashboard/components/ExportPanel";
import {
  Btn,
  Card,
  Disc,
  EmptyState,
  Notice,
  Progress,
  SectionTitle,
  Sheet,
  btnClass,
  formatEventDate,
  formatMoney,
} from "@/features/dashboard/components/ui";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { CategoryTicket, PawnTrack, Ticket, ageLabel, display, order } from "@/shared/components/ui/brand";
import { Knight } from "@/shared/components/ui/chess-pieces";
import { whatsappUrl } from "@/shared/lib/share-file";

/* ----------------------------------------------------------------------------
 * Sin torneo
 * -------------------------------------------------------------------------- */

const STEPS = ["Datos", "Publicar", "Vender"];

export function EmptyTournament({ onCreate }: { onCreate: () => void }) {
  return (
    <EmptyState
      piece={Knight}
      title="Juegas con blancas"
      action={
        <>
          <PawnTrack steps={STEPS} current={0} label="Pasos para vender boletos" />
          <Btn variant="primary" size="lg" full className="mt-5" icon={<Plus className="h-5 w-5" />} onClick={onCreate}>
            Crear torneo
          </Btn>
        </>
      }
    >
      Haz la primera jugada: crea tu torneo. Nadie lo ve hasta que abras la venta.
    </EmptyState>
  );
}

/* ----------------------------------------------------------------------------
 * Portada: el torneo como lo ven los jugadores y el botón que reúne toda la venta
 * -------------------------------------------------------------------------- */

interface SaleActions {
  tournament: Tournament;
  onPublish: (id: number) => Promise<boolean>;
  onSetPaused: (id: number, paused: boolean) => Promise<boolean>;
}

const SALE = {
  draft: { label: "Borrador privado", title: "" },
  open: { label: "Venta abierta", title: "El reloj corre: venta abierta" },
  paused: { label: "Venta en pausa", title: "Reloj detenido: venta en pausa" },
  closed: { label: "Venta cerrada", title: "Cayó la bandera: venta cerrada" },
};

function saleState(t: Tournament): keyof typeof SALE {
  if (t.status !== "Publicado") return "draft";
  if (isSaleClosed(t)) return "closed";
  return t.sale_paused ? "paused" : "open";
}

export function TournamentHero({ tournament, onPublish, onSetPaused }: SaleActions) {
  const [saleOpen, setSaleOpen] = useState(false);
  const sale = saleState(tournament);
  const calm = sale === "open" || sale === "closed";

  return (
    <div className="mt-1 lg:mt-0">
      <span
        className={`inline-flex items-center gap-2 rounded-full px-2.5 py-1 text-[12px] leading-none font-bold ${
          calm ? "bg-[#2F6A35] text-white" : "bg-[#FEF3C7] text-[#92400E]"
        }`}
      >
        <span aria-hidden="true" className={`h-2 w-2 rounded-full ${calm ? "bg-[#A8D97C]" : "bg-[#D97706]"}`} />
        {SALE[sale].label}
      </span>
      <h1
        className={`${display} rise mt-1.5 max-w-[20ch] text-2xl leading-[1.08] font-extrabold text-balance break-words lg:mt-3 lg:text-[36px]`}
      >
        {tournament.name}
      </h1>
      <ul className="rise mt-2 space-y-0.5 text-[13px] text-[#DCE8D4] lg:mt-3 lg:space-y-1 lg:text-[15px]" style={order(1)}>
        <li className="flex items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#A8D97C]" />
          {formatEventDate(tournament.date)}
        </li>
        <li className="flex items-start gap-2">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A8D97C]" />
          <span className="line-clamp-2 max-w-[30ch]">{tournament.venue || tournament.modality}</span>
        </li>
        <li className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-[#A8D97C]" />
          {tournament.system}, {tournament.rounds} rondas, {tournament.time_control}
        </li>
        <li className="flex items-center gap-2">
          <Trophy className="h-4 w-4 shrink-0 text-[#A8D97C]" />
          {formatMoney(tournament.prize_mxn || 0)} en premios
        </li>
      </ul>
      <button type="button" onClick={() => setSaleOpen(true)} className={btnClass("primary", "md", "mt-3 mb-1 w-full sm:w-auto lg:mt-4")}>
        <Megaphone className="h-5 w-5" />
        Publicar venta
      </button>
      {saleOpen && <SaleSheet tournament={tournament} onPublish={onPublish} onSetPaused={onSetPaused} onClose={() => setSaleOpen(false)} />}
    </div>
  );
}

/** Todo lo de la venta: abrirla, compartirla (enlace, WhatsApp, QR), ver la página y pausarla. */
function SaleSheet({ tournament, onPublish, onSetPaused, onClose }: SaleActions & { onClose: () => void }) {
  const sale = saleState(tournament);
  const closed = isSaleClosed(tournament);
  const publicUrl = absoluteUrl(tournamentPath(tournament.slug));
  const invite = `Compra tu boleto para ${tournament.name}`;
  const [view, setView] = useState<"main" | "qr" | "pause">("main");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qr, setQr] = useState<{ url: string; file: File } | null>(null);

  useEffect(() => {
    let alive = true;
    const make = async () => {
      const url = await QRCode.toDataURL(publicUrl, { width: 720, margin: 2, color: { dark: "#1F4A24", light: "#FFFFFF" } });
      const blob = await (await fetch(url)).blob();
      if (alive) setQr({ url, file: new File([blob], `qr-${tournament.slug}.png`, { type: "image/png" }) });
    };
    void make();
    return () => {
      alive = false;
    };
  }, [publicUrl, tournament.slug]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* portapapeles bloqueado: el enlace sigue visible para copiarlo a mano */
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: tournament.name, text: invite, url: publicUrl });
        return;
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return;
      }
    }
    await copyLink();
  };

  if (sale === "draft") {
    const categories = tournament.categories ?? [];
    const checks = [
      { ok: Boolean(tournament.date), label: "Fecha y hora", detail: formatEventDate(tournament.date) },
      {
        ok: !closed,
        label: "Cierre de venta",
        detail: closed ? "Ya pasó: cámbialo en Editar torneo" : formatEventDate(tournament.registration_close_at),
      },
      { ok: Boolean(tournament.venue), label: "Lugar", detail: tournament.venue || "Falta el lugar" },
      {
        ok: categories.length > 0,
        label: "Categorías",
        detail: categories.length > 0 ? `${categories.length} en el tablero` : "Falta al menos una",
      },
    ];
    const ready = checks.every((c) => c.ok);
    return (
      <Sheet
        open
        onClose={onClose}
        title="Publicar venta"
        footer={
          <Btn
            variant="primary"
            size="lg"
            full
            loading={busy}
            disabled={!ready}
            icon={<Rocket className="h-5 w-5" />}
            onClick={async () => {
              setBusy(true);
              try {
                // Al publicarse, esta misma hoja pasa a mostrar cómo compartir la venta.
                await onPublish(tournament.id);
              } finally {
                setBusy(false);
              }
            }}
          >
            {ready ? "Abrir la venta" : "Faltan piezas"}
          </Btn>
        }
      >
        <p className="text-sm leading-relaxed text-[#4A5A4D]">
          Tu jugada de apertura: quien tenga el enlace podrá comprar su boleto. Puedes pausarla cuando quieras.
        </p>
        <ul className="mt-4 space-y-3">
          {checks.map((c) => (
            <li key={c.label} className="flex items-center gap-3">
              <span
                role="img"
                aria-label={c.ok ? "Listo" : "Falta"}
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full font-bold ${
                  c.ok ? "bg-[#81B64C] text-[#14210C]" : "bg-[#FEF3C7] text-[#92400E]"
                }`}
              >
                {c.ok ? <Check className="h-4 w-4" strokeWidth={3} /> : "!"}
              </span>
              <span className="min-w-0 text-sm">
                <span className="block font-bold">{c.label}</span>
                <span className="block truncate text-[13px] text-[#5C6B5F]">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  if (view === "qr") {
    return (
      <Sheet open onClose={onClose} title="QR de la venta">
        <p className="text-sm leading-relaxed text-[#4A5A4D]">Ponlo en el club o en tus redes. Al escanearlo se abre la venta.</p>
        <div className="relative mx-auto my-4 aspect-square w-full max-w-[200px] rounded-[24px] border-2 border-[#DCE8D4] bg-white">
          {qr ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qr.url} alt={`QR de compra para ${tournament.name}`} className="absolute top-2.5 left-2.5 h-[calc(100%-20px)] w-[calc(100%-20px)]" />
          ) : (
            <div className="skeleton-shimmer absolute inset-2.5 rounded-[16px]" />
          )}
        </div>
        {qr && <FileActions file={qr.file} message={`${invite}: ${publicUrl}`} />}
        <Btn variant="ghost" full className="mt-2" onClick={() => setView("main")}>
          Volver
        </Btn>
      </Sheet>
    );
  }

  if (view === "pause") {
    return (
      <Sheet
        open
        onClose={onClose}
        title="¿Detener el reloj?"
        footer={
          <div className="flex gap-3">
            <Btn size="lg" className="flex-1" disabled={busy} onClick={() => setView("main")}>
              Cancelar
            </Btn>
            <Btn
              size="lg"
              variant="danger"
              className="flex-1"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onSetPaused(tournament.id, true);
                } finally {
                  setBusy(false);
                  onClose();
                }
              }}
            >
              Pausar venta
            </Btn>
          </div>
        }
      >
        <p className="text-[15px] leading-relaxed text-[#2F3D32]">
          Nadie podrá comprar hasta que la reanudes. El enlace, los boletos vendidos y el escáner siguen funcionando.
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet open onClose={onClose} title={SALE[sale].title}>
      <div className="grid grid-cols-1 gap-3">
        <p className="flex items-center gap-2 text-sm text-[#4A5A4D]">
          <Calendar className="h-4 w-4 shrink-0 text-[#2A6B2E]" />
          {closed
            ? `Cerró el ${formatEventDate(tournament.registration_close_at)}. Muévela en Editar torneo.`
            : `Cierra el ${formatEventDate(tournament.registration_close_at)}`}
        </p>
        {sale === "paused" && (
          <Btn
            variant="primary"
            size="lg"
            full
            loading={busy}
            icon={<Play className="h-5 w-5" />}
            onClick={async () => {
              setBusy(true);
              try {
                await onSetPaused(tournament.id, false);
              } finally {
                setBusy(false);
              }
            }}
          >
            Reanudar venta
          </Btn>
        )}
        <button
          type="button"
          onClick={() => void copyLink()}
          className="flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-full border-2 border-[#DCE8D4] bg-[#F3F8EF] py-1 pr-1 pl-4 text-left transition hover:border-[#B3D19F]"
        >
          <span className="min-w-0 flex-1 truncate text-sm">{publicUrl.replace(/^https?:\/\//, "")}</span>
          <span
            className={`${display} inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold ${
              copied ? "bg-[#E6F2DE] text-[#2A6B2E]" : "bg-[#1F4A24] text-white"
            }`}
          >
            {copied ? <Check className="h-4 w-4" strokeWidth={3} /> : <Copy className="h-4 w-4" />}
            {copied ? "Copiado" : "Copiar"}
          </span>
        </button>
        <a href={whatsappUrl(`${invite}: ${publicUrl}`)} target="_blank" rel="noopener noreferrer" className={btnClass("whatsapp", "lg", "w-full")}>
          <MessageCircle className="h-5 w-5" />
          Mandar por WhatsApp
        </a>
        <div className="grid grid-cols-3 gap-2">
          <button type="button" onClick={() => setView("qr")} className={TILE}>
            <QrCode className="h-5 w-5" />
            Código QR
          </button>
          <button type="button" onClick={() => void shareLink()} className={TILE}>
            <Share2 className="h-5 w-5" />
            Otra app
          </button>
          <a href={publicUrl} target="_blank" rel="noopener noreferrer" className={TILE}>
            <ExternalLink className="h-5 w-5" />
            Ver página
          </a>
        </div>
        {sale === "open" && (
          <Btn variant="danger" full icon={<Pause className="h-[18px] w-[18px]" />} onClick={() => setView("pause")}>
            Pausar venta
          </Btn>
        )}
      </div>
    </Sheet>
  );
}

const TILE = `${display} flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-[20px] border-2 border-[#DCE8D4] px-1 text-center text-[13px] leading-tight font-bold text-[#1F4A24] transition hover:border-[#B3D19F] active:scale-95`;

/* ----------------------------------------------------------------------------
 * Piezas compartidas
 * -------------------------------------------------------------------------- */

/** Las categorías como los boletos que ve el comprador. Con `sold`, muestra cuántos van vendidos. */
function CategoryTickets({ tournament, sold }: { tournament: Tournament; sold?: Map<number, number> }) {
  const categories = tournament.categories ?? [];
  if (categories.length === 0) {
    return <Notice tone="wait">Tablero vacío: agrega una categoría en Editar torneo.</Notice>;
  }
  return (
    <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2">
      {categories.map((c, i) => {
        const total = c.spots_total || 0;
        const n = sold?.get(c.id) ?? 0;
        return (
          <li key={c.id} className="ticket-shadow rise" style={order(i + 2)}>
            <CategoryTicket
              compact
              cat={c}
              stub={<span className={`${display} text-lg leading-none font-extrabold`}>{c.price_mxn > 0 ? formatMoney(c.price_mxn) : "Gratis"}</span>}
            >
              <span className={`${display} line-clamp-2 text-base leading-tight font-bold break-words`}>{c.name}</span>
              <span className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-2 text-xs leading-snug text-[#4A5A4D]">
                <span>{ageLabel(c)}</span>
                <span className="shrink-0 font-bold tabular-nums">{sold ? `${n} de ${total}` : `${total} lugares`}</span>
              </span>
              {sold && (
                <span className="mt-1 block">
                  <Progress value={n} max={total} />
                </span>
              )}
            </CategoryTicket>
          </li>
        );
      })}
    </ul>
  );
}

function ConfirmSheet({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-3">
          <Btn size="lg" className="flex-1" onClick={onClose} disabled={busy}>
            Cancelar
          </Btn>
          <Btn
            size="lg"
            variant="dark"
            className="flex-1"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
                onClose();
              }
            }}
          >
            {confirmLabel}
          </Btn>
        </div>
      }
    >
      <p className="text-base leading-relaxed text-[#2F3D32]">{body}</p>
    </Sheet>
  );
}

/* ----------------------------------------------------------------------------
 * Borrador
 * -------------------------------------------------------------------------- */

export function DraftHome({
  tournament,
  onEdit,
  onArchive,
}: {
  tournament: Tournament;
  onEdit: () => void;
  onArchive: (id: number) => Promise<boolean>;
}) {
  const [confirmArchive, setConfirmArchive] = useState(false);

  return (
    <div className="space-y-4">
      <div className="mx-auto max-w-md">
        <PawnTrack steps={STEPS} current={1} label="Pasos para vender boletos" />
      </div>
      <section>
        <SectionTitle>Categorías y boletos</SectionTitle>
        <CategoryTickets tournament={tournament} />
      </section>
      <div className="grid grid-cols-2 gap-2.5 lg:max-w-md">
        <Btn icon={<Pencil className="h-[18px] w-[18px]" />} onClick={onEdit}>
          Editar torneo
        </Btn>
        <Btn icon={<Archive className="h-[18px] w-[18px]" />} onClick={() => setConfirmArchive(true)}>
          Archivar
        </Btn>
      </div>

      <ConfirmSheet
        open={confirmArchive}
        onClose={() => setConfirmArchive(false)}
        title="¿Guardar este tablero?"
        body="No se borra nada: queda en Torneos anteriores y lo recuperas cuando quieras."
        confirmLabel="Archivar"
        onConfirm={() => onArchive(tournament.id)}
      />
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Publicado
 * -------------------------------------------------------------------------- */

export function PublishedHome({
  tournament,
  registrations,
  onEdit,
  onFinish,
  onArchive,
  onOpenPlayers,
  onOpenScanner,
}: {
  tournament: Tournament;
  registrations: Registration[];
  onEdit: () => void;
  onFinish: (id: number) => Promise<boolean>;
  onArchive: (id: number) => Promise<boolean>;
  onOpenPlayers: () => void;
  onOpenScanner: () => void;
}) {
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const paid = registrations.filter((r) => r.payment_status === "Pagado" && Number(r.payment_amount ?? 0) > 0).length;
  const { start, busy, error, sheet } = useExport();

  const stats = useMemo(() => {
    const categories = tournament.categories ?? [];
    const total = categories.reduce((a, c) => a + (c.spots_total || 0), 0);
    const active = registrations.filter(isActiveRegistration);
    const byCategory = new Map<number, number>();
    if (registrations.length === 0) for (const c of categories) byCategory.set(c.id, c.spots_taken || 0);
    let arrived = 0;
    for (const r of active) {
      byCategory.set(r.category_id, (byCategory.get(r.category_id) ?? 0) + 1);
      if (r.attendance_status === "Presente") arrived += 1;
    }
    const sold = registrations.length ? active.length : categories.reduce((a, c) => a + (c.spots_taken || 0), 0);
    return { total, sold, arrived, byCategory };
  }, [tournament.categories, registrations]);

  const days = daysUntil(tournament.date);

  const shortcuts: { label: string; hint: string; icon: typeof Users; onClick: () => void; disabled?: boolean }[] = [
    { label: "Jugadores", hint: `${stats.sold} inscritos`, icon: Users, onClick: onOpenPlayers },
    { label: "Asistencia", hint: `${stats.arrived} de ${stats.sold}`, icon: ClipboardCheck, onClick: onOpenScanner },
    {
      label: "Swiss Manager",
      hint: busy ? "Preparando…" : "Para los pareos",
      icon: FileCode,
      onClick: () => void start("xml", tournament, registrations),
      disabled: busy !== null || registrations.length === 0,
    },
    { label: "Editar torneo", hint: "Datos y categorías", icon: Pencil, onClick: onEdit },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
        <div className="ticket-shadow rise">
          <Ticket
            compact
            stub={
              days > 0 ? (
                <>
                  <span className={`${display} text-[26px] leading-none font-extrabold tabular-nums`}>{days}</span>
                  <span className="mt-0.5 text-xs leading-tight font-bold">{days === 1 ? "día falta" : "días faltan"}</span>
                </>
              ) : (
                <span className={`${display} text-lg leading-none font-extrabold`}>{days === 0 ? "Es hoy" : "Ya pasó"}</span>
              )
            }
          >
            <span className="min-w-0 flex-1 py-1 pl-2">
              <span className="flex items-baseline justify-between gap-2">
                <span className="text-sm leading-tight font-bold text-[#4A5A4D]">Boletos vendidos</span>
                <span className={`${display} shrink-0 text-[30px] leading-none font-extrabold tabular-nums`}>
                  {stats.sold}
                  <span className="text-lg text-[#7F9384]"> / {stats.total}</span>
                </span>
              </span>
              <span className="mt-2 block">
                <Progress value={stats.sold} max={stats.total} />
              </span>
            </span>
          </Ticket>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {shortcuts.map(({ label, hint, icon: Icon, onClick, disabled }, i) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              disabled={disabled}
              style={order(i + 1)}
              className="rise flex min-h-14 cursor-pointer items-center gap-2 rounded-[22px] bg-white p-2 text-left shadow-[0_1px_0_#cddfc1,0_5px_16px_rgb(31_74_36/0.08)] transition hover:bg-[#FBFDF9] active:bg-[#EAF2E4] disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Disc>
                <Icon />
              </Disc>
              <span className="min-w-0">
                <span className={`${display} block text-sm leading-tight font-bold`}>{label}</span>
                <span className="block truncate text-xs text-[#4A5A4D]">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
      {error && <Notice tone="alert">{error}</Notice>}

      {days <= 0 && (
        <Card className="flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-[200px] flex-1">
            <h2 className={`${display} text-base font-extrabold`}>¿Jaque mate?</h2>
            <p className="text-[13px] leading-snug text-[#4A5A4D]">Si ya terminó el torneo, finalízalo para cerrar la venta y preparar el siguiente.</p>
          </div>
          <Btn variant="dark" className="grow sm:grow-0" icon={<Flag className="h-[18px] w-[18px]" />} onClick={() => setConfirmFinish(true)}>
            Finalizar torneo
          </Btn>
        </Card>
      )}

      <section>
        <SectionTitle>Categorías y boletos</SectionTitle>
        <CategoryTickets tournament={tournament} sold={stats.byCategory} />
      </section>

      <Btn variant="ghost" full icon={<Archive className="h-[18px] w-[18px]" />} onClick={() => setConfirmArchive(true)}>
        Cancelar y archivar torneo
      </Btn>

      {sheet}
      {paid > 0 ? (
        <ConfirmSheet
          open={confirmArchive}
          onClose={() => setConfirmArchive(false)}
          title="Primero, las devoluciones"
          body={`${paid === 1 ? "Hay 1 boleto pagado" : `Hay ${paid} boletos pagados`}. Devuelve el dinero en Administración y después archiva el torneo. Si ya se jugó, mejor finalízalo.`}
          confirmLabel="Ir a jugadores"
          onConfirm={async () => onOpenPlayers()}
        />
      ) : (
        <ConfirmSheet
          open={confirmArchive}
          onClose={() => setConfirmArchive(false)}
          title="¿Tablas por acuerdo?"
          body="El enlace y los boletos dejan de funcionar. No se borra nada: queda en Torneos anteriores y lo recuperas como borrador."
          confirmLabel="Archivar"
          onConfirm={() => onArchive(tournament.id)}
        />
      )}
      <ConfirmSheet
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        title="¿Finalizar el torneo?"
        body="Se cierran la venta y el escáner, y no se puede volver a abrir. Los jugadores quedan guardados en Torneos anteriores."
        confirmLabel="Finalizar"
        onConfirm={() => onFinish(tournament.id)}
      />
    </div>
  );
}

function isSaleClosed(tournament: Tournament) {
  return new Date(tournament.registration_close_at) < new Date();
}

/** Días completos que faltan para la fecha del torneo (0 = hoy, negativo = ya pasó). */
function daysUntil(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86_400_000);
}
