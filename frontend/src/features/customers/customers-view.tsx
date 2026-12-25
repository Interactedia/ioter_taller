"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserPlus } from "lucide-react";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { FormDrawer } from "@/components/ui/form-drawer";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel, Toolbar } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useCustomerList, useCustomerProjectCounts, useCreateCustomer, type Customer, type CustomerProjectCounts } from "./hooks";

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
  const countsQuery = useCustomerProjectCounts(user.id);
  const countsById = new Map<string, CustomerProjectCounts>(
    ((countsQuery.data as CustomerProjectCounts[] | undefined) ?? []).map((c) => [c.customerId, c]),
  );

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
        <Table head={["Nombre", "Correo", "Teléfono", "Estado", "Proyectos"]}>
          {customers.map((c) => {
            const counts = countsById.get(c.id);
            return (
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
                <td className="px-3 py-3" data-testid="customer-project-counts">
                  {counts ? (
                    <Link
                      href={`/projects?customerId=${c.id}`}
                      className="tnum text-accent hover:text-accent-strong inline-flex items-center gap-2 text-[13px] font-semibold"
                      title={`Ver proyectos de ${c.name}`}
                    >
                      <span className="tnum">{counts.totalProjects}</span>
                      <span className="text-muted-foreground font-normal">
                        ({counts.activeProjects} activos · {counts.deliveredProjects} entregados/cerrados)
                      </span>
                    </Link>
                  ) : (
                    <span className="text-muted-foreground tnum">0</span>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </div>
  );
}

function NewCustomerButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="customers-new-button">
        <UserPlus size={16} aria-hidden />
        Nuevo cliente
      </Button>
      <NewCustomerForm open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NewCustomerForm({ open, onClose }: { open: boolean; onClose: () => void }) {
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
    onClose();
  }

  return (
    <FormDrawer
      open={open}
      title="Nuevo cliente"
      description="Solo nombre, correo, teléfono y dirección."
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      busy={isSubmitting || create.isPending}
      submitLabel="Crear cliente"
      error={create.isError ? errorText(create.error) : null}
    >
      <Field label="Nombre *" error={errors.name?.message}>
        <Input data-testid="customer-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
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
    </FormDrawer>
  );
}
