"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner } from "@/components/ui/table";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useCustomerDetail, useUpdateCustomer } from "./hooks";

const editSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  email: z.union([z.literal(""), z.string().email("Correo inválido")]),
  phone: z.string().max(50, "Máximo 50 caracteres"),
  address: z.string().max(500, "Máximo 500 caracteres"),
});

type EditForm = z.infer<typeof editSchema>;

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function CustomerDetailView({ user, id }: { user: MeUser; id: string }) {
  const canWrite = roleHasPermission(user.role, "customers:write");
  const { data, isPending, isError, error } = useCustomerDetail(user.id, id);

  if (isPending) return <Spinner />;
  if (isError || !data || typeof data !== "object") {
    return <Alert severity="error">{errorText(error) || "No se pudo cargar el cliente."}</Alert>;
  }

  const customer = data as {
    id: string; name: string; email: string | null; phone: string | null;
    address: string | null; notes: string | null; archivedAt: string | null;
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold" data-testid="customer-detail-name">{customer.name}</h1>
          <div className="mt-1">
            {customer.archivedAt ? <Badge tone="muted">Archivado</Badge> : <Badge tone="success">Activo</Badge>}
          </div>
        </div>
        <Link href="/customers" className="text-primary text-sm hover:underline">
          ← Volver a clientes
        </Link>
      </header>

      <section className="bg-surface rounded-lg border p-4">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-sm">Correo</dt>
            <dd className="mt-1 font-medium" data-testid="customer-detail-email">{customer.email ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-sm">Teléfono</dt>
            <dd className="mt-1 font-medium tnum" data-testid="customer-detail-phone">{customer.phone ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-sm">Dirección</dt>
            <dd className="mt-1 font-medium">{customer.address ?? "—"}</dd>
          </div>
          {customer.notes && (
            <div className="sm:col-span-2">
              <dt className="text-muted-foreground text-sm">Notas</dt>
              <dd className="mt-1 font-medium whitespace-pre-wrap">{customer.notes}</dd>
            </div>
          )}
        </dl>
      </section>

      {canWrite ? (
        <EditCustomerForm id={customer.id} initial={{ name: customer.name, email: customer.email ?? "", phone: customer.phone ?? "", address: customer.address ?? "" }} />
      ) : (
        <Alert severity="info">Su rol no permite editar clientes.</Alert>
      )}
    </div>
  );
}

function EditCustomerForm({ id, initial }: { id: string; initial: { name: string; email: string; phone: string; address: string } }) {
  const update = useUpdateCustomer();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EditForm>({ resolver: zodResolver(editSchema), defaultValues: initial });

  async function onSubmit(values: EditForm) {
    setSaved(false);
    await update.mutateAsync({
      id,
      input: {
        name: values.name,
        email: values.email || undefined,
        phone: values.phone || undefined,
        address: values.address || undefined,
      },
    });
    setSaved(true);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="bg-surface space-y-4 rounded-lg border p-4" data-testid="customer-edit-form" noValidate>
      <h2 className="font-medium">Editar cliente</h2>
      {update.isError && <Alert severity="error">{errorText(update.error)}</Alert>}
      {saved && (
        <Alert severity="info" data-testid="customer-edit-saved">
          Cambios guardados.
        </Alert>
      )}
      <Field label="Nombre" error={errors.name?.message}>
        <Input data-testid="customer-edit-name" aria-invalid={errors.name ? true : undefined} {...register("name")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Correo" error={errors.email?.message}>
          <Input type="email" data-testid="customer-edit-email" {...register("email")} />
        </Field>
        <Field label="Teléfono" error={errors.phone?.message}>
          <Input data-testid="customer-edit-phone" {...register("phone")} />
        </Field>
      </div>
      <Field label="Dirección" error={errors.address?.message}>
        <Input data-testid="customer-edit-address" {...register("address")} />
      </Field>
      <Button type="submit" busy={isSubmitting || update.isPending} data-testid="customer-edit-submit">
        Guardar cambios
      </Button>
    </form>
  );
}
