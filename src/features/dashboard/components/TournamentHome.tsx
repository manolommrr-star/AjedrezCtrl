"use client";

import {
  Calendar,
  Check,
  ClipboardCheck,
  Copy,
  Download,
  ExternalLink,
  FileCode,
  Flag,
  MapPin,
  Pause,
  Pencil,
  Plus,
  QrCode,
  Rocket,
  Share2,
  Trash2,
  Trophy,
  Users,
  Wallet,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { absoluteUrl, tournamentPath } from "@/core/lib/routes";
import type { Registration, Tournament } from "@/core/types/supabase";
import { isActiveRegistration } from "@/features/registrations/lib/table-utils";
import { useExportHooks } from "@/features/registrations/hooks/UseExportHooks";
import {
  ActionBar,
  Btn,
  Card,
  SectionTitle,
  Sheet,
  formatEventDate,
  formatMoney,
} from "@/features/dashboard/components/ui";

/* ----------------------------------------------------------------------------
 * Sin torneo
 * -------------------------------------------------------------------------- */

export function EmptyTournament({ onCreate, disabled }: { onCreate: () => void; disabled?: boolean }) {
  return (
    <div className="flex flex-col items-center px-2 pt-10 text-center">
      <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#E6F2DE] text-[#2A6B2E]" aria-hidden>
        <Trophy className="h-8 w-8" />
      </span>
      <h2 className="mt-5 text-xl font-extrabold">Crea tu torneo</h2>
      <p className="mt-2 max-w-xs text-[15px] leading-relaxed text-[#5C6B5F]">
        Lo armas en un par de minutos. Queda como borrador hasta que decidas abrir la venta de boletos.
      </p>
      <ol className="mt-6 w-full max-w-xs space-y-2.5 text-left text-[15px]">
        {["Datos, fecha y lugar", "Categorías con precio y cupo", "Publicas y compartes el enlace"].map((t, i) => (
          <li key={t} className="flex items-center gap-3">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#E6F2DE] text-sm font-bold text-[#2A6B2E]">
              {i + 1}
            </span>
            {t}
          </li>
        ))}
      </ol>
      <Btn
        variant="primary"
        size="lg"
        className="mt-8 w-full max-w-xs"
        icon={<Plus className="h-5 w-5" />}
        onClick={onCreate}
        disabled={disabled}
      >
        Crear torneo
      </Btn>
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Piezas compartidas
 * -------------------------------------------------------------------------- */

function Hero({
  tournament,
  status,
  badge,
  children,
}: {
  tournament: Tournament;
  status: "draft" | "published";
  badge?: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-3xl bg-[#1F4A24] p-5 text-white">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold tracking-wide uppercase ${
          status === "published" ? "bg-[#81B64C]/20 text-[#A8D97C]" : "bg-white/10 text-[#E7C77A]"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${status === "published" ? "bg-[#81B64C]" : "bg-[#E7C77A]"}`} />
        {status === "published" ? badge ?? "Venta abierta" : "Borrador · solo tú lo ves"}
      </span>
      <h2 className="mt-3 text-[22px] leading-tight font-extrabold tracking-tight">{tournament.name}</h2>
      <p className="mt-2 flex items-center gap-2 text-sm text-[#DCE8D4]">
        <Calendar className="h-4 w-4 shrink-0 text-[#81B64C]" />
        {formatEventDate(tournament.date)}
      </p>
      <p className="mt-1 flex items-center gap-2 text-sm text-[#DCE8D4]">
        <MapPin className="h-4 w-4 shrink-0 text-[#81B64C]" />
        <span className="truncate">{tournament.venue || tournament.modality}</span>
      </p>
      {children}
    </div>
  );
}

function CategoryList({ tournament }: { tournament: Tournament }) {
  const categories = tournament.categories ?? [];
  if (categories.length === 0) {
    return (
      <Card className="text-center text-[15px] text-[#5C6B5F]">
        Sin categorías. Edita el torneo para agregar al menos una.
      </Card>
    );
  }
  return (
    <Card className="divide-y divide-[#EAF2E4] p-0">
      {categories.map((c) => (
        <div key={c.id} className="px-4 py-3.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="min-w-0 truncate text-[15px] font-bold">{c.name}</p>
            <p className="shrink-0 text-[15px] font-bold">{formatMoney(c.price_mxn)}</p>
          </div>
          <p className="mt-0.5 text-[13px] text-[#5C6B5F]">
            {c.age_filter === "Libre" ? "Todas las edades" : c.age_filter} · {c.spots_total || 0} lugares
          </p>
        </div>
      ))}
    </Card>
  );
}

function ConfirmSheet({
  open,
  onClose,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2.5">
          <Btn size="lg" className="flex-1" onClick={onClose} disabled={busy}>
            Cancelar
          </Btn>
          <Btn
            size="lg"
            variant={danger ? "danger" : "dark"}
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
      <p className="text-[15px] leading-relaxed text-[#2F3D32]">{body}</p>
    </Sheet>
  );
}

/* ----------------------------------------------------------------------------
 * Borrador
 * -------------------------------------------------------------------------- */

export function DraftHome({
  tournament,
  onEdit,
  onPublish,
  onDelete,
}: {
  tournament: Tournament;
  onEdit: () => void;
  onPublish: (id: number) => Promise<boolean>;
  onDelete: (id: number) => Promise<boolean>;
}) {
  const [publishing, setPublishing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const categories = tournament.categories ?? [];

  const checks = [
    { ok: Boolean(tournament.date), label: "Fecha y hora", detail: formatEventDate(tournament.date) },
    { ok: Boolean(tournament.venue), label: "Lugar", detail: tournament.venue || "Falta el lugar" },
    {
      ok: categories.length > 0,
      label: "Categorías",
      detail: categories.length > 0 ? `${categories.length} con precio y cupo` : "Agrega al menos una",
    },
  ];
  const ready = checks.every((c) => c.ok);

  return (
    <div className="space-y-5 pb-24">
      <Hero tournament={tournament} status="draft" />

      <div>
        <SectionTitle>Antes de publicar</SectionTitle>
        <Card className="space-y-3">
          {checks.map((c) => (
            <div key={c.label} className="flex items-center gap-3">
              <span
                className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                  c.ok ? "bg-[#E6F2DE] text-[#2A6B2E]" : "bg-[#FEF3C7] text-[#92400E]"
                }`}
              >
                {c.ok ? <Check className="h-4 w-4" strokeWidth={3} /> : "!"}
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold">{c.label}</span>
                <span className="block truncate text-[13px] text-[#5C6B5F]">{c.detail}</span>
              </span>
            </div>
          ))}
          <p className="border-t border-[#EAF2E4] pt-3 text-[13px] text-[#5C6B5F]">
            {tournament.system} · {tournament.rounds} rondas · {tournament.time_control} · Bolsa{" "}
            {formatMoney(tournament.prize_mxn || 0)}
          </p>
        </Card>
      </div>

      <div>
        <SectionTitle>Categorías</SectionTitle>
        <CategoryList tournament={tournament} />
      </div>

      <div className="grid gap-2.5">
        <Btn size="lg" full icon={<Pencil className="h-5 w-5" />} onClick={onEdit}>
          Editar torneo
        </Btn>
        <Btn variant="danger" size="lg" full icon={<Trash2 className="h-5 w-5" />} onClick={() => setConfirmDelete(true)}>
          Eliminar borrador
        </Btn>
      </div>

      <ActionBar>
        <Btn
          variant="primary"
          size="lg"
          full
          loading={publishing}
          disabled={!ready}
          icon={<Rocket className="h-5 w-5" />}
          onClick={async () => {
            setPublishing(true);
            try {
              await onPublish(tournament.id);
            } finally {
              setPublishing(false);
            }
          }}
        >
          {ready ? "Publicar y abrir venta" : "Completa los datos para publicar"}
        </Btn>
      </ActionBar>

      <ConfirmSheet
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="¿Eliminar el borrador?"
        body="Se borra el torneo y sus categorías. No se puede deshacer."
        confirmLabel="Eliminar"
        danger
        onConfirm={() => onDelete(tournament.id)}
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
  onUnpublish,
  onFinish,
  onOpenPlayers,
  onOpenScanner,
}: {
  tournament: Tournament;
  registrations: Registration[];
  onEdit: () => void;
  onUnpublish: (id: number) => Promise<boolean>;
  onFinish: (id: number) => Promise<boolean>;
  onOpenPlayers: () => void;
  onOpenScanner: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [confirmPause, setConfirmPause] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const { exportToSwissManagerXml, isExporting, lastExportedFile, exportError } = useExportHooks();

  const publicUrl = absoluteUrl(tournamentPath(tournament.slug));

  useEffect(() => {
    if (!qrOpen) return;
    let cancelled = false;
    void QRCode.toDataURL(publicUrl, { width: 720, margin: 2, color: { dark: "#1F4A24", light: "#FFFFFF" } })
      .then((url) => !cancelled && setQrUrl(url))
      .catch(() => !cancelled && setQrUrl(null));
    return () => {
      cancelled = true;
    };
  }, [qrOpen, publicUrl]);

  const stats = useMemo(() => {
    const categories = tournament.categories ?? [];
    const total = categories.reduce((a, c) => a + (c.spots_total || 0), 0);
    const active = registrations.filter(isActiveRegistration);
    const sold = registrations.length ? active.length : categories.reduce((a, c) => a + (c.spots_taken || 0), 0);
    let arrived = 0;
    for (const r of active) if (r.attendance_status === "Presente") arrived += 1;
    return { total, sold, arrived };
  }, [tournament.categories, registrations]);

  const days = daysUntil(tournament.date);
  const started = days <= 0;
  const closed = tournament.registration_close_at ? new Date(tournament.registration_close_at) < new Date() : false;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard bloqueado: el enlace sigue visible para copiarlo a mano */
    }
  };

  const shareLink = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: tournament.name, text: `Compra tu boleto para ${tournament.name}`, url: publicUrl });
        return;
      } catch (err) {
        if ((err as DOMException).name === "AbortError") return;
      }
    }
    await copyLink();
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`Compra tu boleto para ${tournament.name}: ${publicUrl}`)}`;

  const shortcuts: { label: string; hint: string; icon: typeof Share2; onClick: () => void; tone?: "dark" | "danger" }[] = [
    { label: "Compartir venta", hint: "Enlace, WhatsApp y QR", icon: Share2, onClick: () => setShareOpen(true), tone: "dark" },
    { label: "Jugadores", hint: `${stats.sold} inscritos`, icon: Users, onClick: onOpenPlayers },
    { label: "Asistencia", hint: `${stats.arrived} de ${stats.sold} llegaron`, icon: ClipboardCheck, onClick: onOpenScanner },
    {
      label: "Swiss Manager",
      hint: isExporting ? "Generando…" : "Descargar lista .xml",
      icon: FileCode,
      onClick: () => exportToSwissManagerXml(tournament, registrations),
    },
    { label: "Editar torneo", hint: "Datos y categorías", icon: Pencil, onClick: onEdit },
    { label: "Pausar venta", hint: "Vuelve a borrador", icon: Pause, onClick: () => setConfirmPause(true), tone: "danger" },
  ];

  return (
    <div className="space-y-5">
      <Hero tournament={tournament} status="published" badge={closed ? "Venta cerrada" : undefined}>
        <div className="mt-4 border-t border-white/10 pt-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[13px] font-semibold text-[#B3D19F]">Boletos vendidos</span>
            <span className="text-[13px] font-bold text-[#A8D97C]">
              {days > 1 ? `Faltan ${days} días` : days === 1 ? "Es mañana" : days === 0 ? "Es hoy" : "Ya pasó"}
            </span>
          </div>
          <p className="mt-1 text-3xl font-extrabold tracking-tight">
            {stats.sold}
            <span className="text-lg font-bold text-[#93B585]"> / {stats.total}</span>
          </p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-[#81B64C] transition-all"
              style={{ width: `${stats.total ? Math.min(100, (stats.sold / stats.total) * 100) : 0}%` }}
            />
          </div>
        </div>
      </Hero>

      <div>
        <SectionTitle>Accesos directos</SectionTitle>
        <div className="grid grid-cols-2 gap-2.5">
          {shortcuts.map(({ label, hint, icon: Icon, onClick, tone }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              disabled={label === "Swiss Manager" && (isExporting || registrations.length === 0)}
              className={`flex min-h-[96px] cursor-pointer flex-col justify-between rounded-2xl p-3.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                tone === "dark"
                  ? "bg-[#81B64C] text-[#14210C] active:bg-[#6A9A3D]"
                  : "border border-[#DCE8D4] bg-white active:bg-[#F7FBF4]"
              }`}
            >
              <Icon
                className={`h-6 w-6 ${tone === "dark" ? "" : tone === "danger" ? "text-[#B91C1C]" : "text-[#2A6B2E]"}`}
              />
              <span>
                <span className={`block text-[15px] font-bold ${tone === "danger" ? "text-[#B91C1C]" : ""}`}>{label}</span>
                <span className={`block text-[12px] leading-tight ${tone === "dark" ? "text-[#14210C]/75" : "text-[#5C6B5F]"}`}>
                  {hint}
                </span>
              </span>
            </button>
          ))}
        </div>
        {(exportError || lastExportedFile) && (
          <p
            role="status"
            className={`mt-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
              exportError ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#E6F2DE] text-[#2A6B2E]"
            }`}
          >
            {exportError ?? `Descargado: ${lastExportedFile}`}
          </p>
        )}
      </div>

      <div>
        <SectionTitle>Detalles</SectionTitle>
        <Card className="divide-y divide-[#EAF2E4] p-0">
          <div className="flex items-center gap-3 px-4 py-3.5 text-[15px]">
            <Trophy className="h-5 w-5 shrink-0 text-[#81B64C]" />
            <span className="min-w-0 flex-1">
              {tournament.system} · {tournament.rounds} rondas · {tournament.time_control}
            </span>
          </div>
          <div className="flex items-center gap-3 px-4 py-3.5 text-[15px]">
            <Wallet className="h-5 w-5 shrink-0 text-[#81B64C]" />
            <span className="min-w-0 flex-1">Bolsa de premios {formatMoney(tournament.prize_mxn || 0)}</span>
          </div>
          {tournament.registration_close_at && (
            <div className="flex items-center gap-3 px-4 py-3.5 text-[15px]">
              <Calendar className="h-5 w-5 shrink-0 text-[#81B64C]" />
              <span className="min-w-0 flex-1">
                {closed ? "La venta cerró el " : "La venta cierra el "}
                {formatEventDate(tournament.registration_close_at)}
              </span>
            </div>
          )}
        </Card>
      </div>

      {started && (
        <Card className="space-y-3">
          <div>
            <p className="text-[17px] font-extrabold">¿Ya terminó el torneo?</p>
            <p className="mt-1 text-[14px] leading-snug text-[#5C6B5F]">
              Al finalizarlo se cierra la venta y el escáner, y queda guardado en &quot;Torneos anteriores&quot; para consultar
              y exportar. Después podrás crear el siguiente.
            </p>
          </div>
          <Btn variant="dark" size="lg" full icon={<Flag className="h-5 w-5" />} onClick={() => setConfirmFinish(true)}>
            Finalizar torneo
          </Btn>
        </Card>
      )}

      <Sheet open={shareOpen} onClose={() => setShareOpen(false)} title="Comparte la venta">
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[#F3F8EF] px-3.5 py-3 text-left active:bg-[#EAF2E4]"
          >
            <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-[#2F3D32]">{publicUrl}</span>
            <span className="flex shrink-0 items-center gap-1 text-sm font-bold text-[#2A6B2E]">
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copiado" : "Copiar"}
            </span>
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <Btn variant="primary" icon={<Share2 className="h-5 w-5" />} onClick={() => void shareLink()}>
              Compartir
            </Btn>
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#25D366] px-4 text-[15px] font-bold text-white active:bg-[#1EB257]"
            >
              WhatsApp
            </a>
            <Btn
              icon={<QrCode className="h-5 w-5" />}
              onClick={() => {
                setShareOpen(false);
                setQrOpen(true);
              }}
            >
              Código QR
            </Btn>
            <a
              href={publicUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#DCE8D4] bg-white px-4 text-[15px] font-bold text-[#1C2B1F] active:bg-[#F3F8EF]"
            >
              <ExternalLink className="h-5 w-5" />
              Ver página
            </a>
          </div>
        </div>
      </Sheet>

      <Sheet
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        title="QR para comprar boletos"
        footer={
          qrUrl && (
            <a
              href={qrUrl}
              download={`qr-${tournament.slug}.png`}
              className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[#81B64C] text-base font-bold text-[#14210C] active:bg-[#6A9A3D]"
            >
              <Download className="h-5 w-5" />
              Descargar imagen
            </a>
          )
        }
      >
        <p className="text-[15px] text-[#5C6B5F]">Imprímelo o ponlo en tus redes: al escanearlo se abre la página de compra.</p>
        <div className="relative mx-auto mt-4 aspect-square w-full max-w-[300px] rounded-2xl border border-[#DCE8D4] bg-white">
          {qrUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={qrUrl} alt={`QR de compra para ${tournament.name}`} className="absolute top-3 left-3 h-[calc(100%-24px)] w-[calc(100%-24px)]" />
          ) : (
            <div className="skeleton-shimmer absolute inset-3 rounded-xl" />
          )}
        </div>
      </Sheet>

      <ConfirmSheet
        open={confirmPause}
        onClose={() => setConfirmPause(false)}
        title="¿Pausar la venta?"
        body="La página de compra dejará de estar disponible hasta que lo publiques de nuevo. Los boletos ya vendidos se conservan."
        confirmLabel="Pausar venta"
        danger
        onConfirm={() => onUnpublish(tournament.id)}
      />
      <ConfirmSheet
        open={confirmFinish}
        onClose={() => setConfirmFinish(false)}
        title="¿Finalizar el torneo?"
        body="Se cierran la venta y el escáner del staff. Los jugadores y sus datos se conservan para consultarlos y exportarlos en Torneos anteriores. No se puede volver a abrir."
        confirmLabel="Finalizar"
        onConfirm={() => onFinish(tournament.id)}
      />
    </div>
  );
}

/** Días completos que faltan para la fecha del torneo (0 = hoy, negativo = ya pasó). */
function daysUntil(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const a = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const b = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((a - b) / 86_400_000);
}
