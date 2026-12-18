"use client";

import { ChevronDown, Copy, ExternalLink, Link2, Link2Off, MessageCircle, QrCode, RefreshCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/core/supabase/client";
import { Badge, Btn, Card, Disc, Notice, btnClass } from "@/features/dashboard/components/ui";
import { display } from "@/shared/components/ui/brand";
import { whatsappUrl } from "@/shared/lib/share-file";
import {
  checkinLinkUrl,
  disableCheckinLink,
  getCheckinLink,
  resetCheckinLink,
} from "@/features/qr-checkin/services/checkin-links";

/**
 * El escáner de boletos vive solo en su enlace (/escanear/<token>).
 * Aquí se crea, se abre, se comparte, se cambia o se desactiva.
 */
export function StaffScannerLink({ tournamentId, tournamentName }: { tournamentId: number; tournamentName: string }) {
  const db = createClient() as unknown as SupabaseClient;
  const [token, setToken] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"create" | "reset" | "disable" | null>(null);
  const [confirm, setConfirm] = useState<"reset" | "disable" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let alive = true;
    void getCheckinLink(db, tournamentId).then(({ token: t }) => {
      if (!alive) return;
      setToken(t);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);

  const url = token ? checkinLinkUrl(token) : "";
  const shareText = `Escáner de boletos para ${tournamentName}. Ábrelo en tu celular para marcar la llegada de los jugadores: ${url}`;

  const run = async (kind: "create" | "reset" | "disable") => {
    setBusy(kind);
    setError("");
    if (kind === "disable") {
      const { error: err } = await disableCheckinLink(db, tournamentId);
      if (err) setError("No se pudo desactivar. Intenta de nuevo.");
      else setToken(null);
    } else {
      const { token: t, error: err } = await resetCheckinLink(db, tournamentId);
      if (err || !t) setError("No se pudo crear el enlace. Intenta de nuevo.");
      else {
        setToken(t);
        setExpanded(true); // recién creado: mostrar opciones para compartirlo
      }
    }
    setBusy(null);
    setConfirm(null);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError("No se copió. Mantén presionado el enlace.");
    }
  };

  const share = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Escáner de boletos", text: shareText });
      } catch {
        /* cancelado */
      }
    } else {
      await copy();
    }
  };

  // Con el enlace ya creado, la tarjeta se reduce a una línea para dejar espacio a la lista.
  if (loaded && token && !expanded && !error) {
    return (
      <Card className="flex items-center gap-2 p-2.5">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <Disc>
            <QrCode />
          </Disc>
          <span className="min-w-0">
            <span className={`${display} block text-[15px] leading-tight font-bold`}>Escáner activo</span>
            <span className="flex items-center gap-0.5 text-[13px] text-[#4A5A4D]">
              Opciones
              <ChevronDown className="h-4 w-4" />
            </span>
          </span>
        </button>
        <a href={url} target="_blank" rel="noreferrer" className={btnClass("primary", "sm", "min-h-10 shrink-0")}>
          Abrir
        </a>
        <button
          type="button"
          onClick={() => void share()}
          aria-label="Compartir escáner"
          className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-[#DCE8D4] text-[#1F4A24] transition hover:border-[#B3D19F] active:scale-95"
        >
          <Share2 className="h-[18px] w-[18px]" />
        </button>
      </Card>
    );
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex items-start gap-3">
        <Disc>
          <QrCode />
        </Disc>
        <div className="min-w-0">
          <p className={`${display} flex flex-wrap items-center gap-2 text-lg leading-tight font-bold`}>
            Escáner de boletos
            {token && <Badge tone="ok">Activo</Badge>}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-[#4A5A4D]">
            La torre de la puerta: un enlace para tu staff, sin cuenta. Solo escanea boletos; no ve correos, teléfonos ni CURP.
          </p>
        </div>
      </div>

      {error && <Notice tone="alert">{error}</Notice>}

      {!loaded ? (
        <div className="skeleton-shimmer h-12 rounded-full" />
      ) : !token ? (
        <Btn variant="primary" size="lg" full loading={busy === "create"} icon={<Link2 className="h-5 w-5" />} onClick={() => void run("create")}>
          Generar escáner
        </Btn>
      ) : (
        <>
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className={btnClass("primary", "lg", "w-full")}
          >
            <ExternalLink className="h-5 w-5" />
            Abrir escáner
          </a>
          <div className="rounded-[20px] bg-[#F3F8EF] px-4 py-3 font-mono text-[12px] leading-relaxed break-all text-[#2F3D32] select-all">
            {url}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Btn icon={<Copy className="h-5 w-5" />} onClick={() => void copy()}>
              {copied ? "¡Copiado!" : "Copiar"}
            </Btn>
            <a
              href={whatsappUrl(shareText)}
              target="_blank"
              rel="noreferrer"
              className={btnClass("whatsapp")}
            >
              <MessageCircle className="h-5 w-5" />
              WhatsApp
            </a>
          </div>

          {confirm ? (
            <div className="rounded-[20px] bg-[#FEF3C7] p-4">
              <p className="text-sm leading-snug font-semibold text-[#92400E]">
                {confirm === "reset"
                  ? "El enlace actual dejará de servir. Tendrás que compartir el nuevo."
                  : "El enlace dejará de servir. Puedes generar otro cuando quieras."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <Btn size="sm" onClick={() => setConfirm(null)}>
                  Cancelar
                </Btn>
                <Btn size="sm" variant={confirm === "disable" ? "danger" : "dark"} loading={busy === confirm} onClick={() => void run(confirm)}>
                  {confirm === "reset" ? "Cambiar enlace" : "Desactivar"}
                </Btn>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-1 border-t-2 border-dashed border-[#DCE8D4] pt-3">
              <Btn size="sm" variant="ghost" onClick={() => setExpanded(false)}>
                Ocultar
              </Btn>
              <Btn size="sm" variant="ghost" icon={<RefreshCw className="h-4 w-4" />} onClick={() => setConfirm("reset")}>
                Cambiar enlace
              </Btn>
              <Btn size="sm" variant="ghost" icon={<Link2Off className="h-4 w-4" />} onClick={() => setConfirm("disable")}>
                Desactivar
              </Btn>
            </div>
          )}
        </>
      )}
    </Card>
  );
}
