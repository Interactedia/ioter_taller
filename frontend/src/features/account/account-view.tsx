"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Field, PasswordInput, Alert } from "@/components/ui/primitives";
import { Badge } from "@/components/ui/table";
import { PageHeader, Panel } from "@/components/ui/ds";
import { browserApi, clearCsrfToken, type MeUser } from "@/lib/api/browser";
import { ROLE_LABELS } from "@/lib/auth/navigation";

const schema = z
  .object({
    currentPassword: z.string().min(1, "Requerido").max(128),
    newPassword: z.string().min(8, "Mínimo 8 caracteres").max(128),
    confirm: z.string().min(8, "Mínimo 8 caracteres").max(128),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Las contraseñas no coinciden" });
type Form = z.infer<typeof schema>;

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "INVALID_CREDENTIALS") return "La contraseña actual no es correcta.";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página e inténtelo de nuevo.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function AccountView({ user }: { user: MeUser }) {
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Form>({ resolver: zodResolver(schema), defaultValues: { currentPassword: "", newPassword: "", confirm: "" } });

  async function onSubmit(values: Form) {
    await browserApi.account.changePassword(values.currentPassword, values.newPassword);
    clearCsrfToken();
    setDone(true);
    // El backend revoca las sesiones al cambiar contraseña; redirigir a login.
    setTimeout(() => window.location.assign("/login"), 1500);
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Mi cuenta" description="Datos de su acceso y cambio de contraseña personal." />
      <Panel className="max-w-2xl" title="Datos de la cuenta" bodyClassName="space-y-3">
        <dl className="grid gap-3 sm:grid-cols-2 text-sm">
          <div>
            <dt className="text-muted-foreground text-xs">Nombre</dt>
            <dd className="font-semibold">{user.name}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Correo</dt>
            <dd>{user.email}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Rol</dt>
            <dd className="flex items-center gap-2">
              {ROLE_LABELS[user.role]}
              {user.active ? <Badge tone="success">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>}
            </dd>
          </div>
        </dl>
      </Panel>
      <Panel
        className="max-w-2xl"
        title="Cambiar contraseña"
        description="Al cambiarla se revocan sus sesiones activas y deberá iniciar sesión de nuevo."
        bodyClassName="space-y-4"
      >
        {done ? (
          <Alert severity="info">Contraseña actualizada. Redirigiendo al inicio de sesión…</Alert>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} data-testid="account-password-form" noValidate>
            <div className="space-y-4">
              <Field label="Contraseña actual *" error={errors.currentPassword?.message}>
                <PasswordInput data-testid="account-current-password" aria-invalid={errors.currentPassword ? true : undefined} {...register("currentPassword")} />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Nueva contraseña *" error={errors.newPassword?.message} hint="Mínimo 8 caracteres.">
                  <PasswordInput data-testid="account-new-password" aria-invalid={errors.newPassword ? true : undefined} {...register("newPassword")} />
                </Field>
                <Field label="Confirmar *" error={errors.confirm?.message}>
                  <PasswordInput data-testid="account-confirm-password" aria-invalid={errors.confirm ? true : undefined} {...register("confirm")} />
                </Field>
              </div>
              <Button type="submit" busy={isSubmitting} data-testid="account-change-submit">
                Cambiar contraseña
              </Button>
            </div>
          </form>
        )}
      </Panel>
    </div>
  );
}
