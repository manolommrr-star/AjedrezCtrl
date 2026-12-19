"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { CreditCard, Link2, Unlink } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "@/core/lib/errors";
import { createClient } from "@/core/supabase/client";
import type { Tournament } from "@/core/types/supabase";
import { Badge, Btn, Card, Disc, Notice, Sheet } from "@/features/dashboard/components/ui";
import { FEE_PERCENT, startConnection } from "@/features/payments/mercado-pago";
import { display } from "@/shared/components/ui/brand";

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
    if (err) setError(errorMessage(err, "No pudimos consultar tu cuenta conectada. Inténtalo otra vez."));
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
    if (err) setError(errorMessage(err, "No se pudo cambiar el cobro en línea."));
    else await onChanged();
    setBusy(null);
  };

  const disconnect = async () => {
    setBusy("disconnect");
    setError("");
    const { error: err } = await db.rpc("disconnect_payment_account");
    if (err) setError(errorMessage(err, "No se pudo desconectar la cuenta."));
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
    <Card className="space-y-3.5 p-4">
      <div className="flex items-start gap-3">
        <Disc>
          <CreditCard />
        </Disc>
        <div className="min-w-0 flex-1">
          <p className={`${display} flex flex-wrap items-center gap-2 text-base leading-tight font-bold`}>
            Cobro en línea
            {active && <Badge tone="ok">Conectada</Badge>}
            {account?.status === "reconnect" && <Badge tone="wait">Vuelve a conectar</Badge>}
          </p>
          <p className="mt-0.5 text-[13px] leading-snug break-words text-[#4A5A4D]">
            {active
              ? account.label
              : account?.status === "reconnect"
                ? "Se perdió la conexión. Por ahora los jugadores no pueden pagar en línea."
                : "Cobra cada boleto al momento. El dinero llega a tu Mercado Pago."}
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
          className="flex w-full cursor-pointer items-center gap-3 rounded-[20px] bg-[#F3F8EF] px-3.5 py-2.5 text-left disabled:cursor-wait disabled:opacity-60"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-bold">Cobrar los boletos en línea</span>
            <span className="block text-[13px] leading-snug text-[#5C6B5F]">
              {on ? "El boleto se activa al pagarse. Los apartados para pagar en la entrada siguen igual." : "Se apartan ahora y se pagan en la entrada."}
            </span>
          </span>
          <span
            aria-hidden
            className={`flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition ${on ? "bg-[#2A6B2E]" : "bg-[#B3C4A8]"}`}
          >
            <span className={`h-6 w-6 rounded-full bg-white shadow-sm transition ${on ? "translate-x-6" : ""}`} />
          </span>
        </button>
      )}
      {active && !tournament && (
        <p className="rounded-[20px] bg-[#F3F8EF] px-3.5 py-2.5 text-[13px] text-[#5C6B5F]">
          Primero crea tu torneo; luego activa aquí el cobro.
        </p>
      )}

      {FEE_PERCENT > 0 && feeExempt !== null && (
        <p className="text-[13px] leading-snug text-[#4A5A4D]">
          {feeExempt ? (
            <>
              Por boleto en línea solo se descuenta la comisión de Mercado Pago.{" "}
              <strong className="text-[#2F3D32]">AjedrezCtrl no te cobra comisión</strong>.
            </>
          ) : (
            <>
              Por boleto en línea se descuenta la comisión de Mercado Pago y{" "}
              <strong className="text-[#2F3D32]">{FEE_PERCENT}% de AjedrezCtrl</strong>.
            </>
          )}{" "}
          El jugador paga el precio publicado.
        </p>
      )}

      {error && <Notice tone="alert">{error}</Notice>}

      {active ? (
        <Btn size="lg" full icon={<Unlink className="h-5 w-5" />} disabled={busy !== null} onClick={() => setConfirming(true)}>
          Desconectar cuenta
        </Btn>
      ) : (
        <Btn
          variant="primary"
          size="lg"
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
        <p className="text-base leading-relaxed text-[#2F3D32]">
          Los boletos se pagarán en la entrada. Los ya pagados siguen siendo válidos, pero si los reembolsas en Mercado Pago tendrás que marcarlos aquí a mano.
        </p>
      </Sheet>
    </Card>
  );
}
