"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/core/supabase/client";
import { BrandMark } from "@/features/dashboard/components/DashboardShell";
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
        return { kind: "error", message: "Inicia sesión en este navegador y conecta la cuenta otra vez desde Ajustes." };
      }
      const res = await finishConnection(db, code, oauthState);
      return res.data ? { kind: "done", label: res.data.label } : { kind: "error", message: res.error ?? "" };
    };
    void finish().then(setState);
  }, []);

  return (
    <main className="grid min-h-dvh place-items-center bg-[#F3F8EF] px-5 text-[#1C2B1F]">
      <div className="w-full max-w-sm">
        <div className="rounded-t-2xl bg-[#1F4A24] px-5 py-4 text-white">
          <BrandMark />
        </div>
        <div className="rounded-b-2xl border border-t-0 border-[#DCE8D4] bg-white p-5" aria-live="polite">
          {state.kind === "working" && (
            <p className="flex items-center gap-3 text-[15px] font-semibold">
              <Loader2 className="h-5 w-5 animate-spin text-[#2A6B2E]" />
              Conectando tu cuenta…
            </p>
          )}
          {state.kind === "done" && (
            <>
              <h1 className="flex items-center gap-2.5 text-lg font-bold">
                <CheckCircle2 className="h-6 w-6 shrink-0 text-[#2A6B2E]" />
                Mercado Pago conectado
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed break-words text-[#5C6B5F]">
                {state.label}. Falta un paso: en Ajustes activa «Cobrar los boletos en línea».
              </p>
            </>
          )}
          {state.kind === "error" && (
            <>
              <h1 className="flex items-center gap-2.5 text-lg font-bold">
                <XCircle className="h-6 w-6 shrink-0 text-[#B91C1C]" />
                No se conectó la cuenta
              </h1>
              <p className="mt-2 text-[15px] leading-relaxed text-[#5C6B5F]">{state.message}</p>
            </>
          )}
          {state.kind !== "working" && (
            <Link
              href="/"
              className="mt-5 flex min-h-12 items-center justify-center rounded-xl bg-[#81B64C] px-4 text-[15px] font-bold text-[#14210C] active:bg-[#6A9A3D]"
            >
              Volver al panel
            </Link>
          )}
        </div>
      </div>
    </main>
  );
}
