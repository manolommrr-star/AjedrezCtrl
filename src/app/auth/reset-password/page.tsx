"use client";

import { KeyRound } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { createClient } from "@/core/supabase/client";
import { AuthAlert, AuthLayout, PasswordField, authErrorMessage, authLinkClass } from "@/features/auth/AuthLayout";
import { Btn } from "@/features/dashboard/components/ui";

const MIN_PASSWORD = 6;

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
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
      subtitle="Elige una contraseña que recuerdes. Después entrarás directo a tu panel."
      footer={
        <Link href="/auth/forgot-password" className={authLinkClass}>
          ¿El enlace venció? Pide otro
        </Link>
      }
    >
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        {done && <AuthAlert tone="success">Listo, contraseña actualizada. Entrando a tu panel…</AuthAlert>}
        <PasswordField
          id="password"
          label="Contraseña nueva"
          autoComplete="new-password"
          autoFocus
          hint={`Mínimo ${MIN_PASSWORD} caracteres.`}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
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
