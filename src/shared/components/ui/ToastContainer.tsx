"use client";

import { AlertCircle, Check } from "lucide-react";
import type { ToastMessage } from "@/core/types/supabase";

export function ToastContainer({ toasts }: { toasts: ToastMessage[] }) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed inset-x-4 bottom-20 z-50 flex flex-col gap-2.5 sm:inset-x-auto sm:right-6 sm:bottom-6"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === "success";
        return (
          <div
            key={toast.id}
            className={`flex w-full items-center gap-2.5 rounded-xl border border-[#DCE8D4] bg-white px-4 py-3 shadow-lg sm:min-w-[300px] sm:max-w-[400px] ${
              isSuccess
                ? "border-l-4 border-l-[#81B64C]"
                : "border-l-4 border-l-[#DC2626]"
            }`}
          >
            <div
              className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                isSuccess
                  ? "bg-[#E6F2DE] text-[#2A6B2E]"
                  : "bg-[#FEE2E2] text-[#DC2626]"
              }`}
            >
              {isSuccess ? (
                <Check className="h-3.5 w-3.5" strokeWidth={3} />
              ) : (
                <AlertCircle className="h-3.5 w-3.5" strokeWidth={2.5} />
              )}
            </div>
            <span className="text-[13px] font-medium text-[#1C2B1F]">
              {toast.message}
            </span>
          </div>
        );
      })}
    </div>
  );
}
