"use client";

import { ChevronDown, Copy, ExternalLink, Link2, Link2Off, MessageCircle, QrCode, RefreshCw, Share2 } from "lucide-react";
import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/core/supabase/client";
import { Btn, Card } from "@/features/dashboard/components/ui";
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
      setError("No se pudo copiar. Mantén presionado el enlace para copiarlo.");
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
      <Card className="flex items-center gap-2 py-3">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left"
        >
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
            <QrCode className="h-5 w-5" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-[15px] font-extrabold">Escáner activo</span>
            <span className="flex items-center gap-0.5 text-[12px] text-[#5C6B5F]">
              Opciones
              <ChevronDown className="h-3.5 w-3.5" />
            </span>
          </span>
        </button>
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#81B64C] px-3 text-sm font-bold text-[#14210C] active:bg-[#6A9A3D]"
        >
          <ExternalLink className="h-4 w-4" />
          Abrir
        </a>
        <button
          type="button"
          onClick={() => void share()}
          aria-label="Compartir escáner"
          className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-xl border border-[#DCE8D4] active:bg-[#F3F8EF]"
        >
          <Share2 className="h-4 w-4" />
        </button>
      </Card>
    );
  }

  return (
    <Card className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
          <QrCode className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[17px] font-extrabold">
            Escáner de boletos
            {token && (
              <span className="rounded-full bg-[#E6F2DE] px-2 py-0.5 text-[11px] font-bold text-[#2A6B2E]">Activo</span>
            )}
          </p>
          <p className="mt-0.5 text-[14px] leading-snug text-[#5C6B5F]">
            Se abre con un enlace en cualquier celular, sin cuenta. Quien lo tenga solo puede escanear boletos y marcar
            llegadas: no ve correos, teléfonos ni CURP.
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-sm font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {!loaded ? (
        <div className="skeleton-shimmer h-14 rounded-2xl" />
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
            className="flex min-h-14 items-center justify-center gap-2 rounded-2xl bg-[#81B64C] text-base font-bold text-[#14210C] active:bg-[#6A9A3D]"
          >
            <ExternalLink className="h-5 w-5" />
            Abrir escáner
          </a>
          <div className="rounded-xl border border-[#DCE8D4] bg-[#F3F8EF] px-3 py-2.5 font-mono text-[12px] break-all text-[#2F3D32] select-all">
            {url}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <Btn size="sm" icon={<Share2 className="h-4 w-4" />} onClick={() => void share()}>
              Compartir
            </Btn>
            <Btn size="sm" icon={<Copy className="h-4 w-4" />} onClick={() => void copy()}>
              {copied ? "¡Listo!" : "Copiar"}
            </Btn>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-[#25D366] px-3 text-sm font-bold text-white active:opacity-90"
            >
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
          </div>

          {confirm ? (
            <div className="rounded-xl bg-[#FFF7E0] p-3">
              <p className="text-sm text-[#5C4400]">
                {confirm === "reset"
                  ? "El enlace actual dejará de funcionar y tendrás que compartir el nuevo."
                  : "Nadie podrá usar el enlace actual. Puedes generar otro cuando quieras."}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Btn size="sm" onClick={() => setConfirm(null)}>
                  Cancelar
                </Btn>
                <Btn size="sm" variant={confirm === "disable" ? "danger" : "dark"} loading={busy === confirm} onClick={() => void run(confirm)}>
                  {confirm === "reset" ? "Cambiar enlace" : "Desactivar"}
                </Btn>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 border-t border-[#EAF2E4] pt-3">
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
