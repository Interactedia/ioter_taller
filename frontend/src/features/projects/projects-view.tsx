"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useProjectList, useCreateProject, isProjectFinancial, type Project } from "./hooks";
import { useCustomerList } from "@/features/customers/hooks";

const createSchema = z.object({
  customerId: z.string().uuid("Seleccione un cliente"),
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  saleAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)"),
  saleTax: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)"),
  dueDate: z.string(),
});

type CreateForm = z.infer<typeof createSchema>;

const STATUS_TONES: Record<Project["status"], "neutral" | "info" | "warning" | "success" | "danger" | "muted"> = {
  DRAFT: "neutral",
  ACTIVE: "info",
  ON_HOLD: "warning",
  DELIVERED: "success",
  CLOSED: "muted",
  CANCELLED: "danger",
};

const STATUS_LABELS: Record<Project["status"], string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activo",
  ON_HOLD: "En pausa",
  DELIVERED: "Entregado",
  CLOSED: "Cerrado",
  CANCELLED: "Cancelado",
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "INVALID_PAYLOAD") return "Datos inválidos. Revise el formulario.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

function money(n: string): string {
  return `$${n}`;
}

function dateText(d: string | Record<string, never> | null): string {
  return typeof d === "string" ? d : "—";
}

export function ProjectsView({ user }: { user: MeUser }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const canCreate = roleHasPermission(user.role, "projects:create");
  const canSeeFinancial = roleHasPermission(user.role, "projects:financial");
  const { data, isPending, isError, error } = useProjectList(user.id, { q: query || undefined, limit: 50 });
  const list = (data as { items?: Project[] } | undefined);
  const projects = list?.items ?? [];

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Proyectos</h1>
        {canCreate && <NewProjectButton />}
      </header>

      <form
        className="flex gap-2"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(search.trim());
        }}
      >
        <Input
          type="search"
          placeholder="Buscar por nombre o folio"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Buscar proyectos"
          data-testid="projects-search"
          className="max-w-md"
        />
        <Button type="submit" variant="outline" data-testid="projects-search-submit">
          Buscar
        </Button>
      </form>

      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && projects.length === 0 && (
        <EmptyState message="Sin proyectos todavía." testId="projects-empty" />
      )}
      {!isPending && !isError && projects.length > 0 && (
        <Table head={canSeeFinancial ? ["Folio", "Nombre", "Estado", "Entrega", "Avance", "Total"] : ["Folio", "Nombre", "Estado", "Entrega", "Avance"]}>
          {projects.map((p) => (
            <tr key={p.id} className="hover:bg-muted/50">
              <td className="px-3 py-2.5 tnum">
                <Link href={`/projects/${p.id}`} className="text-primary hover:underline" data-testid="project-folio-link">
                  IOT-{p.folio}
                </Link>
              </td>
              <td className="px-3 py-2.5">{p.name}</td>
              <td className="px-3 py-2.5">
                <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
              </td>
              <td className="text-muted-foreground px-3 py-2.5">{dateText(p.dueDate)}</td>
              <td className="text-muted-foreground px-3 py-2.5 tnum">{p.progress}%</td>
              {canSeeFinancial && (
                <td className="px-3 py-2.5 tnum">{isProjectFinancial(p) ? money(p.saleTotal) : "—"}</td>
              )}
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function NewProjectButton() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button onClick={() => setOpen(true)} data-testid="projects-new-button">
        Nuevo proyecto
      </Button>
    );
  }
  return <NewProjectForm onDone={() => setOpen(false)} />;
}

function NewProjectForm({ onDone }: { onDone: () => void }) {
  const create = useCreateProject();
  const customersQuery = useCustomerList("", { limit: 100, active: true });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { customerId: "", name: "", saleAmount: "", saleTax: "", dueDate: "" },
  });

  const customers = (customersQuery.data as { items?: { id: string; name: string }[] } | undefined)?.items ?? [];

  async function onSubmit(values: CreateForm) {
    await create.mutateAsync({
      customerId: values.customerId,
      name: values.name,
      saleAmount: values.saleAmount,
      saleTax: values.saleTax,
      dueDate: values.dueDate || undefined,
    });
    onDone();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="bg-surface space-y-4 rounded-lg border p-4" data-testid="project-create-form" noValidate>
      <h2 className="font-medium">Nuevo proyecto</h2>
      {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
      {customersQuery.isPending && <Spinner label="Cargando clientes…" />}
      <Field label="Cliente *" error={errors.customerId?.message}>
        <select
          data-testid="project-customer-select"
          className="bg-surface h-11 w-full rounded-md border px-3 text-sm focus-visible:outline-2 focus-visible:outline-focus"
          aria-invalid={errors.customerId ? true : undefined}
          {...register("customerId")}
        >
          <option value="">Seleccione…</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Nombre del proyecto *" error={errors.name?.message}>
        <Input data-testid="project-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Venta neta (MXN) *" error={errors.saleAmount?.message} hint="Decimal, sin IVA. Ej: 15000.00">
          <Input inputMode="decimal" data-testid="project-sale-amount" {...register("saleAmount")} />
        </Field>
        <Field label="IVA de venta (MXN) *" error={errors.saleTax?.message} hint="Decimal. Ej: 2400.00">
          <Input inputMode="decimal" data-testid="project-sale-tax" {...register("saleTax")} />
        </Field>
      </div>
      <Field label="Fecha de entrega" error={errors.dueDate?.message}>
        <Input type="date" data-testid="project-due-date" {...register("dueDate")} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" busy={isSubmitting || create.isPending} data-testid="project-create-submit">
          Crear proyecto
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
