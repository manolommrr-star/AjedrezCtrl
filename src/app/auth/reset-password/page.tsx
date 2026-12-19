"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type SubmitEvent } from "react";
import { authErrorMessage } from "@/core/lib/errors";
import { formValue } from "@/core/lib/form";
import { createClient } from "@/core/supabase/client";
import { AuthAlert, AuthLayout, PasswordField, authLinkClass } from "@/features/auth/AuthLayout";
import { Btn } from "@/features/dashboard/components/ui";

const MIN_PASSWORD = 10; // igual que auth.minimum_password_length

export default function ResetPasswordPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = formValue(e.currentTarget, "password");
    setError("");
    if (password.length < MIN_PASSWORD) {
      setError(`La contraseña debe tener al menos ${MIN_PASSWORD} caracteres.`);
      return;
    }
    setLoading(true);
    const { error: err } = await createClient().auth.updateUser({ password });
    if (err) {
      setError(authErrorMessage(err));
      setLoading(false);
      return;
    }
    setDone(true);
    setLoading(false);
    setTimeout(() => router.push("/"), 1500);
  };

  return (
    <AuthLayout
      title="Nueva contraseña"
      subtitle="Protege a tu rey: elige una que solo tú sepas."
      footer={
        <Link href="/auth/forgot-password" className={authLinkClass}>
          ¿El enlace venció? Pide otro
        </Link>
      }
    >
      <form method="post" onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-5">
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        {done && <AuthAlert tone="success">Enroque hecho: contraseña nueva. Entrando…</AuthAlert>}
        <PasswordField
          id="password"
          label="Contraseña nueva"
          autoComplete="new-password"
          autoFocus
          hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
        />
        <Btn
          type="submit"
          variant="primary"
          size="lg"
          full
          loading={loading}
          disabled={done}
          icon={<KeyRound className="h-5 w-5" />}
        >
          Guardar contraseña
        </Btn>
      </form>
    </AuthLayout>
  );
}
