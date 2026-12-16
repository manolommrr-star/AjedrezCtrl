import type { Metadata } from "next";
import { ConnectReturnPage } from "@/features/payments/ConnectReturnPage";

export const metadata: Metadata = {
  title: "Conectar Mercado Pago — AjedrezCtrl",
  robots: { index: false, follow: false },
  referrer: "no-referrer", // la dirección trae el código de autorización
};

export default function MercadoPagoRoute() {
  return <ConnectReturnPage />;
}
