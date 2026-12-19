"use client";

import { MailCheck, Send } from "lucide-react";
import Link from "next/link";
import { useState, type SubmitEvent } from "react";
import { authErrorMessage } from "@/core/lib/errors";
import { formValue } from "@/core/lib/form";
import { resetPassword } from "@/core/supabase/session";
import { AuthAlert, AuthField, AuthLayout, EMAIL_RE } from "@/features/auth/AuthLayout";
import { Btn, btnClass } from "@/features/dashboard/components/ui";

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
          <span className="grid h-20 w-20 place-items-center rounded-full bg-[#1F4A24] text-[#A8D97C]">
            <MailCheck className="h-8 w-8" />
          </span>
          <p className="mt-5 text-base leading-relaxed text-[#2F3D32]">
            Si <strong>{email}</strong> tiene cuenta, te llegará un enlace en unos minutos. Revisa también spam.
          </p>
          <Link
            href="/auth/login"
            className={btnClass("dark", "lg", "mt-7 w-full")}
          >
            Volver a iniciar sesión
          </Link>
          <Btn variant="ghost" className="mt-3" onClick={() => setSent(false)}>
            Usar otro correo
          </Btn>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="¿Olvidaste tu contraseña?"
      subtitle="Hasta los maestros olvidan. Te mandamos un enlace para crear otra."
      backHref="/auth/login"
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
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
