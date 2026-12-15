"use client";

import { LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { signIn } from "@/core/supabase/session";
import {
  AuthAlert,
  AuthField,
  AuthLayout,
  EMAIL_RE,
  PasswordField,
  authErrorMessage,
} from "@/features/auth/AuthLayout";
import { Btn } from "@/features/dashboard/components/ui";

function LoginPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const message = searchParams.get("message");
  const errorParam = searchParams.get("error");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    if (!EMAIL_RE.test(email.trim())) {
      setError("Escribe un correo válido.");
      return;
    }
    if (!password) {
      setError("Escribe tu contraseña.");
      return;
    }
    setLoading(true);
    const { error: err } = await signIn(email.trim(), password);
    if (err) {
      setError(authErrorMessage(err));
      setLoading(false);
      return;
    }
    router.push("/");
    router.refresh();
  };

  return (
    <AuthLayout
      title="Inicia sesión"
      subtitle="Entra a tu panel para administrar tu torneo."
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {message && <AuthAlert tone="success">{message}</AuthAlert>}
        {errorParam && !error && <AuthAlert tone="error">{authErrorMessage({ message: errorParam })}</AuthAlert>}
        {error && <AuthAlert tone="error">{error}</AuthAlert>}

        <AuthField
          id="email"
          label="Correo"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="tu@correo.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <PasswordField
          id="password"
          label="Contraseña"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          action={
            <Link href="/auth/forgot-password" className="text-[13px] font-semibold text-[#2A6B2E]">
              ¿La olvidaste?
            </Link>
          }
        />

        <Btn type="submit" variant="primary" size="lg" full loading={loading} icon={<LogIn className="h-5 w-5" />}>
          Entrar
        </Btn>
      </form>

      <p className="mt-6 rounded-xl bg-white px-4 py-3 text-[13px] leading-relaxed text-[#5C6B5F]">
        ¿Compraste un boleto? No necesitas cuenta: entra a la página del torneo con el correo que usaste.
      </p>
    </AuthLayout>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[#1F4A24]" />}>
      <LoginPageContent />
    </Suspense>
  );
}
