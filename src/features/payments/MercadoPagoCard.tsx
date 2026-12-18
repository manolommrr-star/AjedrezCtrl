"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CreditCard, Link2, Unlink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/core/supabase/client";
import type { Tournament } from "@/core/types/supabase";
import { Btn, Card, Sheet } from "@/features/dashboard/components/ui";
import { FEE_PERCENT, startConnection } from "@/features/payments/mercado-pago";

interface Account {
  status: "active" | "reconnect";
  label: string | null;
}

/** Conecta la cuenta de Mercado Pago del organizador y activa el cobro en línea del torneo. */
export function MercadoPagoCard({
  tournament,
  onChanged,
}: {
  tournament: Tournament | null;
  onChanged: () => Promise<void> | void;
}) {
  const db = createClient() as unknown as SupabaseClient;
  const [account, setAccount] = useState<Account | null | undefined>(undefined); // undefined: cargando
  const [feeExempt, setFeeExempt] = useState<boolean | null>(null); // null: no se sabe
  const [busy, setBusy] = useState<"connect" | "toggle" | "disconnect" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [{ data, error: err }, { data: organizer }] = await Promise.all([
      db.rpc("my_payment_account"),
      db.from("organizers").select("fee_exempt").maybeSingle(),
    ]);
    if (err) setError("No pudimos consultar tu cuenta de Mercado Pago.");
    setFeeExempt((organizer as { fee_exempt: boolean } | null)?.fee_exempt ?? null);
    setAccount((data as Account | null) ?? null);
  }, [db]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    // Al volver con "atrás" desde Mercado Pago, el botón no se queda cargando.
    const onShow = (e: PageTransitionEvent) => e.persisted && setBusy(null);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pageshow", onShow);
    };
  }, [load]);

  const connect = async () => {
    setBusy("connect");
    setError("");
    const { data, error: err } = await startConnection(db);
    if (data) {
      window.location.assign(data.url);
      return; // sigue cargando hasta salir de la página
    }
    setError(err ?? "");
    setBusy(null);
  };

  const toggle = async () => {
    if (!tournament) return;
    setBusy("toggle");
    setError("");
    const { error: err } = await db
      .from("tournaments")
      .update({ online_payment: !tournament.online_payment })
      .eq("id", tournament.id);
    if (err) setError(err.code === "P0001" ? err.message : "No se pudo cambiar el cobro en línea.");
    else await onChanged();
    setBusy(null);
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError("");
    const { error: err } = await db.rpc("disconnect_payment_account");
    if (err) setError(err.code === "P0001" ? err.message : "No se pudo desconectar la cuenta.");
    else {
      await load();
      await onChanged();
    }
    setConfirming(false);
    setBusy(null);
  };

  const active = account?.status === "active";
  const on = Boolean(tournament?.online_payment);

  return (
    <Card className="space-y-3.5">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#E6F2DE] text-[#2A6B2E]">
          <CreditCard className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[15px] font-bold">
            Cobro en línea
            {active && (
              <span className="rounded-full bg-[#E6F2DE] px-2 py-0.5 text-[11px] font-bold text-[#2A6B2E]">Conectada</span>
            )}
            {account?.status === "reconnect" && (
              <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-bold text-[#92400E]">Vuelve a conectar</span>
            )}
          </p>
          <p className="mt-0.5 text-[13px] leading-relaxed break-words text-[#5C6B5F]">
            {active
              ? account.label
              : account?.status === "reconnect"
                ? "Mercado Pago dejó de autorizar la conexión. Mientras tanto los jugadores no pueden pagar en línea."
                : "Conecta tu cuenta para que los jugadores paguen al comprar. El dinero llega a tu Mercado Pago."}
          </p>
        </div>
      </div>

      {active && tournament && (
        <button
          type="button"
          role="switch"
          aria-checked={on}
          disabled={busy !== null}
          onClick={() => void toggle()}
          className="flex w-full cursor-pointer items-center gap-3 rounded-xl bg-[#F3F8EF] px-3.5 py-3 text-left disabled:cursor-wait disabled:opacity-60"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Cobrar los boletos en línea</span>
            <span className="block text-[13px] leading-snug text-[#5C6B5F]">
              {on ? "El boleto se activa al pagarse. Los que ya se apartaron para pagar en la entrada siguen igual." : "Ahora se apartan sin cobro y se paga en la entrada."}
            </span>
          </span>
          <span
            aria-hidden
            className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition ${on ? "bg-[#2A6B2E]" : "bg-[#B3C4A8]"}`}
          >
            <span className={`h-6 w-6 rounded-full bg-white shadow-sm transition ${on ? "translate-x-5" : ""}`} />
          </span>
        </button>
      )}
      {active && !tournament && (
        <p className="rounded-xl bg-[#F3F8EF] px-3.5 py-3 text-[13px] text-[#5C6B5F]">
          Cuando crees tu torneo podrás activar aquí el cobro en línea.
        </p>
      )}

      {FEE_PERCENT > 0 && feeExempt !== null && (
        <p className="text-[13px] leading-relaxed text-[#5C6B5F]">
          {feeExempt ? (
            <>
              Por cada boleto pagado en línea solo se te descuenta la comisión de Mercado Pago.{" "}
              <strong className="text-[#2F3D32]">AjedrezCtrl no te cobra comisión</strong>.
            </>
          ) : (
            <>
              Por cada boleto pagado en línea se te descuenta la comisión de Mercado Pago y{" "}
              <strong className="text-[#2F3D32]">{FEE_PERCENT}% de AjedrezCtrl</strong>.
            </>
          )}{" "}
          El jugador paga el precio publicado.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-[14px] font-medium text-[#B91C1C]">
          {error}
        </p>
      )}

      {active ? (
        <Btn full icon={<Unlink className="h-5 w-5" />} disabled={busy !== null} onClick={() => setConfirming(true)}>
          Desconectar cuenta
        </Btn>
      ) : (
        <Btn
          variant="primary"
          full
          icon={<Link2 className="h-5 w-5" />}
          loading={account === undefined || busy === "connect"}
          onClick={() => void connect()}
        >
          {account?.status === "reconnect" ? "Volver a conectar" : "Conectar Mercado Pago"}
        </Btn>
      )}

      <Sheet
        open={confirming}
        onClose={() => setConfirming(false)}
        title="¿Desconectar Mercado Pago?"
        footer={
          <Btn variant="danger" size="lg" full loading={busy === "disconnect"} onClick={() => void disconnect()}>
            Desconectar
          </Btn>
        }
      >
        <p className="text-[15px] leading-relaxed text-[#2F3D32]">
          Tus torneos dejarán de cobrar en línea y los boletos se pagarán en la entrada. Los que ya están pagados siguen
          siendo válidos, pero si los reembolsas en Mercado Pago tendrás que marcarlos aquí a mano.
        </p>
      </Sheet>
    </Card>
  );
}
