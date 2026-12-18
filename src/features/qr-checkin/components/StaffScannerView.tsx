"use client";

import { LinkIcon } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createScannerClient } from "@/core/supabase/scanner-client";
import { BrandMark, display } from "@/shared/components/ui/brand";
import { ScanScreen } from "@/features/dashboard/components/ScanScreen";
import { formatEventDate } from "@/features/dashboard/components/ui";
import {
  getScannerSession,
  scannerCheckIn,
  scannerUndo,
  type ScannerCounts,
  type ScannerSession,
} from "@/features/qr-checkin/services/checkin-links";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Escáner delegado: el staff marca llegadas con el enlace, sin cuenta. */
export function StaffScannerView({ token }: { token: string }) {
  const db = createScannerClient();
  const validToken = UUID_RE.test(token);
  const [state, setState] = useState<"loading" | "ready" | "invalid">(validToken ? "loading" : "invalid");
  const [session, setSession] = useState<ScannerSession | null>(null);
  const [counts, setCounts] = useState<ScannerCounts>({ total: 0, arrived: 0 });

  const refresh = useCallback(async () => {
    const { session: s, error } = await getScannerSession(db, token);
    if (error) return; // sin conexión: conserva lo que hay
    if (!s) {
      setState("invalid");
      return;
    }
    setSession(s);
    setCounts(s.counts);
    setState("ready");
  }, [db, token]);

  useEffect(() => {
    if (!validToken) return;
    const first = setTimeout(() => void refresh(), 0);
    // Otros escáneres pueden estar marcando llegadas: actualiza el contador.
    const id = setInterval(() => void refresh(), 20000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [refresh, validToken]);

  if (state === "invalid") {
    return (
      <div className="flex min-h-dvh flex-col bg-[#1F4A24] px-6 pt-[max(env(safe-area-inset-top),20px)] text-white">
        <BrandMark />
        <div className="mx-auto flex max-w-sm flex-1 flex-col items-center justify-center pb-16 text-center">
          <span className="grid h-20 w-20 place-items-center rounded-full bg-white/10 text-[#F5C451]">
            <LinkIcon className="h-8 w-8" />
          </span>
          <h1 className={`${display} mt-6 text-3xl leading-tight font-extrabold`}>Enlace fuera de juego</h1>
          <p className="mt-2 text-base leading-relaxed text-[#C6DDB8]">
            El organizador lo cambió o el torneo ya cerró. Pídele el enlace nuevo.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#1F4A24] text-white">
      <header className="sticky top-0 z-20 bg-[#1F4A24]/95 backdrop-blur">
        <div className="mx-auto flex max-w-md items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),10px)] pb-3">
          <BrandMark compact />
          <div className="min-w-0 flex-1">
            <p className={`${display} truncate text-lg leading-tight font-bold`}>
              {session?.tournament.name ?? "Cargando…"}
            </p>
            <p className="truncate text-[13px] text-[#C6DDB8]">
              {session ? formatEventDate(session.tournament.date) : " "}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-[#D5EAC5] px-3 py-1.5 text-[13px] leading-none font-bold text-[#1F4A24]">
            Staff
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-md px-4 pt-4 pb-[max(env(safe-area-inset-bottom),24px)]">
        {state === "loading" ? (
          <div className="space-y-4">
            <div className="h-20 animate-pulse rounded-[26px] bg-white/5" />
            <div className="aspect-square animate-pulse rounded-[36px] bg-white/5" />
          </div>
        ) : (
          <ScanScreen
            arrived={counts.arrived}
            total={counts.total}
            hasTournament
            onValidate={async (raw) => {
              const { result, counts: c } = await scannerCheckIn(db, token, raw);
              if (c) setCounts(c);
              if (result.title === "Enlace desactivado") setState("invalid");
              return result;
            }}
            onUndo={async (id) => {
              const { ok, counts: c } = await scannerUndo(db, token, id);
              if (c) setCounts(c);
              return ok;
            }}
          />
        )}
      </main>
    </div>
  );
}
