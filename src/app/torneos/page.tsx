import type { Metadata } from "next";
import { TournamentPage } from "@/features/tournaments/components/TournamentPage";

export const metadata: Metadata = {
  title: "Comprar boleto — AjedrezCtrl",
  description: "Elige tu categoría y compra tu boleto de acceso al torneo.",
};

export default function TournamentPublicPage() {
  return <TournamentPage />;
}
