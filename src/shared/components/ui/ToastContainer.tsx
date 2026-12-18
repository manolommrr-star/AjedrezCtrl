"use client";

import { AlertCircle, Check } from "lucide-react";
import type { ToastMessage } from "@/core/types/supabase";

export function ToastContainer({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-4 bottom-[calc(80px+env(safe-area-inset-bottom))] z-[70] flex flex-col items-center gap-2.5 lg:inset-x-auto lg:right-8 lg:bottom-8 lg:items-end"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const ok = toast.type === "success";
        return (
          <div
            key={toast.id}
            className={`rise flex max-w-[420px] items-center gap-3 rounded-[28px] py-2.5 pr-5 pl-2.5 shadow-[0_10px_24px_-6px_rgb(20_33_12/0.45)] ${
              ok ? "bg-[#14210C] text-white" : "bg-[#B91C1C] text-white"
            }`}
          >
            <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${ok ? "bg-[#81B64C] text-[#14210C]" : "bg-white text-[#B91C1C]"}`}>
              {ok ? <Check className="h-5 w-5" strokeWidth={3} /> : <AlertCircle className="h-5 w-5" strokeWidth={2.5} />}
            </span>
            <span className="text-[15px] leading-snug font-semibold">{toast.message}</span>
          </div>
        );
      })}
    </div>
  );
}
