"use client";

import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useState, type InputHTMLAttributes, type ReactNode } from "react";
import { BrandMark, display, fieldClass, linkClass } from "@/shared/components/ui/brand";
import { Knight } from "@/shared/components/ui/chess-pieces";
import { Notice, labelClass } from "@/features/dashboard/components/ui";

/**
 * Pantallas de acceso del organizador (entrar, contraseñas): la misma composición
 * que la página de venta, con el lado verde arriba en celular y a la izquierda en escritorio.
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
    <div className="flex min-h-dvh flex-col bg-[#F3F8EF] text-[#1C2B1F] lg:flex-row">
      <header className="relative shrink-0 overflow-hidden rounded-b-[40px] bg-[#1F4A24] text-white lg:flex lg:w-[42%] lg:rounded-r-[56px] lg:rounded-bl-none">
        <Knight className="pointer-events-none absolute -right-8 -bottom-9 h-[250px] w-[210px] text-[#2B6131] lg:-right-14 lg:-bottom-24 lg:h-[470px] lg:w-[395px]" />
        <div className="relative mx-auto flex w-full max-w-md flex-col px-5 pt-[max(env(safe-area-inset-top),16px)] pb-8 lg:mx-0 lg:max-w-none lg:px-12 lg:py-10">
          <div className="flex h-11 items-center gap-2">
            {backHref && (
              <Link href={backHref} aria-label="Volver" className="-ml-2 grid h-11 w-11 place-items-center rounded-full transition hover:bg-white/10 active:scale-95">
                <ArrowLeft className="h-5 w-5" />
              </Link>
            )}
            <BrandMark />
          </div>
          <div className="lg:my-auto">
            <h1 className={`${display} rise mt-6 max-w-[12ch] text-[36px] leading-[1.05] font-extrabold text-balance lg:text-[56px]`}>{title}</h1>
            {subtitle && <p className="rise mt-3 max-w-[30ch] text-base leading-relaxed text-[#DCE8D4] lg:text-lg">{subtitle}</p>}
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-5 pt-7 pb-[max(env(safe-area-inset-bottom),24px)] lg:my-auto lg:flex-none lg:py-10">
        {children}
        {footer && <div className="mt-8 text-center text-[15px] text-[#4A5A4D]">{footer}</div>}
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
      <input id={id} name={id} className={fieldClass} {...props} />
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
        <input id={id} name={id} type={visible ? "text" : "password"} className={`${fieldClass} pr-14`} {...props} />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          className="absolute top-1/2 right-1.5 grid h-11 w-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-[#5C6B5F] active:bg-[#E6F2DE]"
        >
          {visible ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
        </button>
      </div>
      {hint && <p className="mt-1.5 px-1 text-[13px] text-[#5C6B5F]">{hint}</p>}
    </div>
  );
}

export function AuthAlert({ tone, children }: { tone: "error" | "success"; children: ReactNode }) {
  return <Notice tone={tone === "error" ? "alert" : "ok"}>{children}</Notice>;
}

export const authLinkClass = linkClass;

/** Supabase devuelve errores en inglés: tradúcelos a mensajes útiles. */
export function authErrorMessage(err: { message?: string; status?: number } | null | undefined): string {
  const msg = err?.message ?? "";
  const m = msg.toLowerCase();
  if (err?.status === 429 || m.includes("rate limit") || m.includes("security purposes"))
    return "Demasiadas jugadas seguidas. Espera un momento.";
  if (m.includes("invalid login credentials")) return "Correo o contraseña incorrectos.";
  if (m.includes("email not confirmed")) return "Confirma tu correo antes de entrar (revisa tu bandeja).";
  if (m.includes("already registered") || m.includes("already been registered"))
    return "Ya existe una cuenta con este correo. Inicia sesión.";
  if (m.includes("password should be at least") || m.includes("weak password"))
    return "La contraseña debe tener al menos 10 caracteres.";
  if (m.includes("should be different")) return "La nueva contraseña debe ser distinta a la anterior.";
  if (m.includes("auth session missing") || m.includes("could not authenticate"))
    return "El enlace ya no es válido o venció. Pide uno nuevo.";
  if (m.includes("signups not allowed")) return "Por ahora no se pueden crear cuentas nuevas.";
  if (m.includes("failed to fetch") || m.includes("network")) return "Sin conexión. Revisa tu internet.";
  if (m.includes("invalid") && m.includes("email")) return "Ese correo no parece válido.";
  return msg || "Algo salió mal. Inténtalo otra vez.";
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
