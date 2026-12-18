"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/core/supabase/client";
import { btnClass } from "@/features/dashboard/components/ui";
import { BrandMark, display } from "@/shared/components/ui/brand";
import { finishConnection } from "@/features/payments/mercado-pago";

type State = { kind: "working" } | { kind: "done"; label: string } | { kind: "error"; message: string };

/** Mercado Pago regresa aquí después de que el organizador autoriza su cuenta. */
export function ConnectReturnPage() {
  const [state, setState] = useState<State>({ kind: "working" });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // el código es de un solo uso
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const oauthState = params.get("state");
    window.history.replaceState(null, "", window.location.pathname);

    const finish = async (): Promise<State> => {
      if (!code || !oauthState) return { kind: "error", message: "No se autorizó la conexión." };
      const db = createClient() as unknown as SupabaseClient;
      const { data } = await db.auth.getSession();
      if (!data.session) {
        return { kind: "error", message: "Inicia sesión aquí y conecta la cuenta otra vez desde Ajustes." };
      }
      const res = await finishConnection(db, code, oauthState);
      return res.data ? { kind: "done", label: res.data.label } : { kind: "error", message: res.error ?? "" };
    };
    void finish().then(setState);
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center bg-[#F3F8EF] px-5 text-[#1C2B1F]">
      <div className="w-full max-w-sm">
        <div className="ticket-top rounded-t-[32px] bg-[#1F4A24] px-6 py-6 text-white">
          <BrandMark />
        </div>
        <div className="ticket-bottom relative -mt-px rounded-b-[32px] bg-white px-6 pt-7 pb-8" aria-live="polite">
          {state.kind === "working" && (
            <p className="flex items-center gap-3 text-base font-bold">
              <Loader2 className="h-5 w-5 animate-spin text-[#2A6B2E]" />
              Conectando tu cuenta…
            </p>
          )}
          {state.kind === "done" && (
            <>
              <h1 className={`${display} flex items-center gap-2.5 text-2xl leading-tight font-extrabold`}>
                <CheckCircle2 className="h-7 w-7 shrink-0 text-[#2A6B2E]" />
                Mercado Pago conectado
              </h1>
              <p className="mt-2 text-base leading-relaxed break-words text-[#4A5A4D]">
                {state.label}. Falta una jugada: activa «Cobrar los boletos en línea» en Ajustes.
              </p>
            </>
          )}
          {state.kind === "error" && (
            <>
              <h1 className={`${display} flex items-center gap-2.5 text-2xl leading-tight font-extrabold`}>
                <XCircle className="h-7 w-7 shrink-0 text-[#B91C1C]" />
                No se conectó la cuenta
              </h1>
              <p className="mt-2 text-base leading-relaxed text-[#4A5A4D]">{state.message}</p>
            </>
          )}
          {state.kind !== "working" && (
            <Link
              href="/"
              className={btnClass("primary", "lg", "mt-7 w-full")}
            >
              Volver al panel
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
