"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserPlus } from "lucide-react";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel, Toolbar } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useCustomerList, useCreateCustomer, type Customer } from "./hooks";

const createSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  email: z.union([z.literal(""), z.string().email("Correo inválido")]),
  phone: z.string().max(50, "Máximo 50 caracteres"),
  address: z.string().max(500, "Máximo 500 caracteres"),
});

type CreateForm = z.infer<typeof createSchema>;

const ERROR_MESSAGES: Record<string, string> = {
  NOT_AUTHENTICATED: "Su sesión expiró. Vuelva a iniciar sesión.",
  CSRF_INVALID: "Token inválido. Recargue la página e inténtelo de nuevo.",
  ORIGIN_NOT_ALLOWED: "Origen no autorizado.",
  INVALID_PAYLOAD: "Datos inválidos. Revise el formulario.",
  UPSTREAM_UNAVAILABLE: "El backend no está disponible.",
  UPSTREAM_TIMEOUT: "El backend no respondió a tiempo.",
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    return ERROR_MESSAGES[code] ?? "Error inesperado. Inténtelo de nuevo.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function CustomersView({ user }: { user: MeUser }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const canWrite = roleHasPermission(user.role, "customers:write");
  const { data, isPending, isError, error } = useCustomerList(user.id, { q: query || undefined, limit: 50 });

  const customers = (data as { items?: Customer[] } | undefined)?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        description="Directorio de clientes del taller con su estado y contacto."
        actions={canWrite ? <NewCustomerButton /> : undefined}
      />

      <Toolbar>
        <form
          className="flex w-full max-w-xl gap-2"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(search.trim());
          }}
        >
          <Input
            type="search"
            placeholder="Buscar por nombre, correo o teléfono"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar clientes"
            data-testid="customers-search"
            className="flex-1"
          />
          <Button type="submit" variant="outline" data-testid="customers-search-submit">
            Buscar
          </Button>
        </form>
      </Toolbar>

      {isPending && <Spinner />}
      {isError && (
        <Alert severity="error" data-testid="customers-error">
          {errorText(error)}
        </Alert>
      )}
      {!isPending && !isError && customers.length === 0 && (
        <EmptyState message="Sin clientes todavía. Cree el primero para comenzar." testId="customers-empty" />
      )}
      {!isPending && !isError && customers.length > 0 && (
        <Table head={["Nombre", "Correo", "Teléfono", "Estado"]}>
          {customers.map((c) => (
            <tr key={c.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="px-3 py-3">
                <Link
                  href={`/customers/${c.id}`}
                  className="font-semibold underline decoration-border underline-offset-4 transition-colors duration-150 hover:decoration-accent"
                  data-testid="customer-name-link"
                >
                  {c.name}
                </Link>
              </td>
              <td className="text-muted-foreground px-3 py-3">{c.email ?? "—"}</td>
              <td className="text-muted-foreground tnum px-3 py-3">{c.phone ?? "—"}</td>
              <td className="px-3 py-3">
                {c.archivedAt ? <Badge tone="muted">Archivado</Badge> : <Badge tone="success">Activo</Badge>}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function NewCustomerButton() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} data-testid="customers-new-button">
        <UserPlus size={16} aria-hidden />
        Nuevo cliente
      </Button>
    );
  }
  return <NewCustomerForm onDone={() => setOpen(false)} />;
}

function NewCustomerForm({ onDone }: { onDone: () => void }) {
  const create = useCreateCustomer();
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { name: "", email: "", phone: "", address: "" },
  });

  async function onSubmit(values: CreateForm) {
    await create.mutateAsync({
      name: values.name,
      email: values.email || undefined,
      phone: values.phone || undefined,
      address: values.address || undefined,
    });
    onDone();
  }

  return (
    <Panel
      className="max-w-2xl"
      title="Nuevo cliente"
      description="Solo nombre, correo, teléfono y dirección."
      bodyClassName="space-y-4"
    >
      <form onSubmit={handleSubmit(onSubmit)} data-testid="customer-create-form" noValidate>
        {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        <div className="space-y-4">
          <Field label="Nombre *" error={errors.name?.message}>
            <Input
              data-testid="customer-name-input"
              aria-invalid={errors.name ? true : undefined}
              {...register("name")}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Correo" error={errors.email?.message}>
              <Input type="email" data-testid="customer-email-input" {...register("email")} />
            </Field>
            <Field label="Teléfono" error={errors.phone?.message}>
              <Input data-testid="customer-phone-input" {...register("phone")} />
            </Field>
          </div>
          <Field label="Dirección" error={errors.address?.message}>
            <Input data-testid="customer-address-input" {...register("address")} />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || create.isPending} data-testid="customer-create-submit">
              Crear cliente
            </Button>
            <Button type="button" variant="ghost" onClick={onDone}>
              Cancelar
            </Button>
          </div>
        </div>
      </form>
    </Panel>
  );
}
