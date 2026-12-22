"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Field, Input, PasswordInput, Alert } from "@/components/ui/primitives";
import { browserApi, ApiError, clearCsrfToken } from "@/lib/api/browser";

const loginSchema = z.object({
  email: z.string().min(1, "El correo es requerido").email("Correo electrónico inválido"),
  password: z.string().min(1, "La contraseña es requerida"),
});

type LoginForm = z.infer<typeof loginSchema>;

const ERROR_MESSAGES: Record<string, string> = {
  INVALID_CREDENTIALS: "Correo o contraseña incorrectos.",
  RATE_LIMITED: "Demasiados intentos fallidos. Espere unos minutos e inténtelo de nuevo.",
  UPSTREAM_UNAVAILABLE: "El backend no está disponible. Inténtelo más tarde.",
  UPSTREAM_TIMEOUT: "El backend no respondió a tiempo. Inténtelo de nuevo.",
  ORIGIN_NOT_ALLOWED: "Origen no autorizado.",
  INVALID_PAYLOAD: "Solicitud inválida.",
};

export function LoginForm() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    mode: "onBlur",
  });

  async function onSubmit(values: LoginForm) {
    setFormError(null);
    try {
      await browserApi.login(values.email, values.password);
      clearCsrfToken(); // nuevo token CSRF ligado a la nueva sesión
      queryClient.clear(); // sin contaminación entre identidades
      router.replace("/");
    } catch (error) {
      if (error instanceof ApiError) {
        setFormError(ERROR_MESSAGES[error.code] ?? "Error inesperado. Inténtelo de nuevo.");
      } else {
        setFormError("Error inesperado. Inténtelo de nuevo.");
      }
    }
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      {formError && <Alert severity="error">{formError}</Alert>}
      <Field label="Correo electrónico" error={errors.email?.message}>
        <Input
          type="email"
          autoComplete="username"
          data-testid="login-email"
          aria-invalid={errors.email ? true : undefined}
          {...register("email")}
        />
      </Field>
      <Field label="Contraseña" error={errors.password?.message}>
        <PasswordInput
          autoComplete="current-password"
          data-testid="login-password"
          aria-invalid={errors.password ? true : undefined}
          {...register("password")}
        />
      </Field>
      <Button type="submit" busy={isSubmitting} className="w-full" data-testid="login-submit">
        {isSubmitting ? "Iniciando sesión…" : "Iniciar sesión"}
      </Button>
    </form>
  );
}
