"use client";

import { useSyncExternalStore } from "react";
import { TournamentPublicView } from "./TournamentPublicView";

const subscribe = () => () => {};
const readSlug = () => new URLSearchParams(window.location.search).get("t")?.trim() ?? "";

/** Lee el torneo de `?t=` en el navegador (el sitio es estático). */
export function TournamentPage() {
  const slug = useSyncExternalStore(subscribe, readSlug, () => null);

  if (slug === null) {
    return (
      <div className="min-h-dvh bg-[#F3F8EF]">
        <div className="h-64 rounded-b-[40px] bg-[#1F4A24] lg:h-dvh lg:w-[42%] lg:rounded-r-[56px] lg:rounded-bl-none" />
      </div>
    );
  }

  if (!slug) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F3F8EF] px-6 text-center">
        <div>
          <h1 className="text-xl font-extrabold">Enlace incompleto</h1>
          <p className="mt-2 text-[15px] text-[#5C6B5F]">Pide al organizador el enlace de compra del torneo.</p>
        </div>
      </div>
    );
  }

  return <TournamentPublicView slug={slug} />;
}
