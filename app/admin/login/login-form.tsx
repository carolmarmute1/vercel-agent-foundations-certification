"use client";

import { useFormStatus } from "react-dom";
import { loginAction } from "@/lib/admin-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface LoginFormProps {
  hasError: boolean;
}

export function LoginForm({ hasError }: LoginFormProps) {
  return (
    <form action={loginAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Senha</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          autoFocus
        />
      </div>
      {hasError && (
        <p role="alert" className="text-sm text-destructive">
          Não foi possível entrar. Verifique a senha e tente novamente mais tarde.
        </p>
      )}
      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? "Entrando…" : "Entrar"}
    </Button>
  );
}
