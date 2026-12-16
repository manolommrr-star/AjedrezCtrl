"use client";

import { MailCheck, Send } from "lucide-react";
import Link from "next/link";
import { useState, type SubmitEvent } from "react";
import { formValue } from "@/core/lib/form";
import { resetPassword } from "@/core/supabase/session";
import { AuthAlert, AuthField, AuthLayout, EMAIL_RE, authErrorMessage } from "@/features/auth/AuthLayout";
import { Btn } from "@/features/dashboard/components/ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = formValue(e.currentTarget, "email").trim();
    setError("");
    if (!EMAIL_RE.test(value)) {
      setError("Escribe un correo válido.");
      return;
    }
    setLoading(true);
    const { error: err } = await resetPassword(value);
    setLoading(false);
    if (err) {
      setError(authErrorMessage(err));
      return;
    }
    setEmail(value);
    setSent(true);
  };

  if (sent) {
    return (
      <AuthLayout title="Revisa tu correo" backHref="/auth/login">
        <div className="flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#E6F2DE] text-[#2A6B2E]">
            <MailCheck className="h-8 w-8" />
          </span>
          <p className="mt-5 text-[15px] leading-relaxed text-[#2F3D32]">
            Si <strong>{email}</strong> tiene cuenta, te llegará un enlace para crear una contraseña nueva. Puede
            tardar unos minutos; revisa también spam.
          </p>
          <Link
            href="/auth/login"
            className="mt-6 inline-flex min-h-14 w-full items-center justify-center rounded-2xl bg-[#1F4A24] text-base font-bold text-white"
          >
            Volver a iniciar sesión
          </Link>
          <button
            type="button"
            onClick={() => setSent(false)}
            className="mt-3 min-h-12 cursor-pointer text-[15px] font-semibold text-[#5C6B5F]"
          >
            Usar otro correo
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="¿Olvidaste tu contraseña?"
      subtitle="Escribe tu correo y te mandamos un enlace para crear una nueva."
      backHref="/auth/login"
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        <AuthField
          id="email"
          label="Correo"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          autoFocus
          placeholder="tu@correo.com"
          defaultValue={email}
        />
        <Btn type="submit" variant="primary" size="lg" full loading={loading} icon={<Send className="h-5 w-5" />}>
          Enviar enlace
        </Btn>
      </form>
    </AuthLayout>
  );
}
