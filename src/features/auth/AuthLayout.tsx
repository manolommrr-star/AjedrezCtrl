"use client";

import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { BrandMark } from "@/features/dashboard/components/DashboardShell";
import { inputClass, labelClass } from "@/features/dashboard/components/ui";

/**
 * Pantallas de acceso del organizador (login, registro, contraseñas):
 * encabezado oscuro como el panel y formulario claro de una columna.
 */
export function AuthLayout({
  title,
  subtitle,
  backHref,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  backHref?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-[#F3F8EF] text-[#1C2B1F]">
      <header className="bg-[#1F4A24] text-white">
        <div className="mx-auto max-w-md px-5 pt-[max(env(safe-area-inset-top),16px)] pb-7">
          <div className="flex h-11 items-center justify-between">
            {backHref ? (
              <Link
                href={backHref}
                aria-label="Volver"
                className="-ml-2 grid h-11 w-11 place-items-center rounded-full active:bg-white/10"
              >
                <ArrowLeft className="h-5 w-5" />
              </Link>
            ) : (
              <BrandMark />
            )}
            {backHref && <BrandMark compact />}
          </div>
          <h1 className="mt-5 text-[28px] leading-tight font-extrabold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-2 text-[15px] leading-relaxed text-[#C6DDB8]">{subtitle}</p>}
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 pt-6 pb-[max(env(safe-area-inset-bottom),24px)]">
        {children}
        {footer && <div className="mt-8 text-center text-[15px] text-[#5C6B5F]">{footer}</div>}
      </main>
    </div>
  );
}

export function AuthField({
  id,
  label,
  action,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; action?: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
        {action}
      </div>
      <input id={id} name={id} className={inputClass} {...props} />
    </div>
  );
}

export function PasswordField({
  id,
  label,
  action,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { id: string; label: string; action?: ReactNode; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className={labelClass}>
          {label}
        </label>
        {action}
      </div>
      <div className="relative">
        <input id={id} name={id} type={visible ? "text" : "password"} className={`${inputClass} pr-12`} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          className="absolute top-1/2 right-1 grid h-10 w-10 -translate-y-1/2 cursor-pointer place-items-center rounded-xl text-[#5C6B5F] active:bg-black/5"
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      {hint && <p className="mt-1 text-[12px] text-[#5C6B5F]">{hint}</p>}
    </div>
  );
}

export function AuthAlert({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl px-4 py-3 text-[15px] font-medium ${
        tone === "error" ? "bg-[#FEE2E2] text-[#B91C1C]" : "bg-[#E6F2DE] text-[#2A6B2E]"
      }`}
    >
      {children}
    </p>
  );
}

export const authLinkClass = "font-bold text-[#2A6B2E] underline-offset-4 hover:underline";

/** Supabase devuelve errores en inglés: tradúcelos a mensajes útiles. */
export function authErrorMessage(err: { message?: string; status?: number } | null | undefined): string {
  const msg = err?.message ?? "";
  const m = msg.toLowerCase();
  if (err?.status === 429 || m.includes("rate limit") || m.includes("security purposes"))
    return "Demasiados intentos. Espera un momento y vuelve a intentar.";
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Confirma tu correo antes de entrar (revisa tu bandeja).";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Ya existe una cuenta con este correo. Inicia sesión.";
  if (m.includes("password should be at least") || m.includes("weak password"))
    return "La contraseña debe tener al menos 6 caracteres.";
  if (m.includes("should be different")) return "La nueva contraseña debe ser distinta a la anterior.";
  if (m.includes("auth session missing") || m.includes("could not authenticate"))
    return "El enlace ya no es válido o venció. Pide uno nuevo.";
  if (m.includes("signups not allowed")) return "Por ahora no se pueden crear cuentas nuevas.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Sin conexión. Revisa tu internet.";
  if (m.includes("invalid") && m.includes("email")) return "Ese correo no parece válido.";
  return msg || "Algo salió mal. Inténtalo de nuevo.";
}

/**
 * Lee un campo directo del formulario al enviarlo. Los campos de acceso no
 * guardan su valor en estado: algunos gestores de contraseñas los rellenan sin
 * avisar a React, y un campo controlado los vería vacíos y borraría el valor.
 */
export function formValue(form: HTMLFormElement, name: string): string {
  return String(new FormData(form).get(name) ?? "");
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
