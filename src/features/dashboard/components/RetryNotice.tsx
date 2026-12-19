"use client";

import { useState } from "react";
import { Notice } from "@/features/dashboard/components/ui";

/** Algo no cargó: qué pasó y cómo reintentarlo. */
export function RetryNotice({ message, onRetry, className }: { message: string; onRetry: () => Promise<unknown>; className?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Notice tone="alert" className={className}>
      {message}{" "}
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onRetry();
          } finally {
            setBusy(false);
          }
        }}
        className="cursor-pointer font-bold underline underline-offset-4 disabled:opacity-60"
      >
        {busy ? "Reintentando…" : "Reintentar"}
      </button>
    </Notice>
  );
}
