"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FolderPlus } from "lucide-react";
import { Button, Field, Input, Select, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Meter, PageHeader, Panel, Toolbar } from "@/components/ui/ds";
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
    if (code === "ORIGIN_NOT_ALLOWED") return "Origen no autorizado.";
    if (code === "INVALID_PAYLOAD") return "Datos inválidos. Revise el formulario.";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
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
  const list = data as { items?: Project[] } | undefined;
  const projects = list?.items ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Proyectos"
        description="Cartera de proyectos del taller: folio, estado, avance y entrega."
        actions={canCreate ? <NewProjectButton /> : undefined}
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
            placeholder="Buscar por nombre o folio"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar proyectos"
            data-testid="projects-search"
            className="flex-1"
          />
          <Button type="submit" variant="outline" data-testid="projects-search-submit">
            Buscar
          </Button>
        </form>
      </Toolbar>

      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && projects.length === 0 && (
        <EmptyState message="Sin proyectos todavía." testId="projects-empty" />
      )}
      {!isPending && !isError && projects.length > 0 && (
        <Table
          head={
            canSeeFinancial
              ? ["Folio", "Nombre", "Estado", "Entrega", "Avance", "Total"]
              : ["Folio", "Nombre", "Estado", "Entrega", "Avance"]
          }
        >
          {projects.map((p) => (
            <tr key={p.id} className="hover:bg-muted/60 transition-colors duration-150">
              <td className="tnum px-3 py-3">
                <Link
                  href={`/projects/${p.id}`}
                  className="text-muted-foreground font-mono text-[12.5px] underline decoration-border underline-offset-4 transition-colors duration-150 hover:text-foreground hover:decoration-accent"
                  data-testid="project-folio-link"
                >
                  IOT-{p.folio}
                </Link>
              </td>
              <td className="px-3 py-3 font-medium">{p.name}</td>
              <td className="px-3 py-3">
                <Badge tone={STATUS_TONES[p.status]}>{STATUS_LABELS[p.status]}</Badge>
              </td>
              <td className="text-muted-foreground tnum px-3 py-3">{dateText(p.dueDate)}</td>
              <td className="px-3 py-3">
                <Meter value={p.progress} label={`${p.progress}%`} className="min-w-32" />
              </td>
              {canSeeFinancial && (
                <td className="tnum px-3 py-3 font-medium">
                  {isProjectFinancial(p) ? money(p.saleTotal) : "—"}
                </td>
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
        <FolderPlus size={16} aria-hidden />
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
    <Panel
      className="max-w-2xl"
      title="Nuevo proyecto"
      description="El folio commercial se asigna al crear el proyecto."
      bodyClassName="space-y-4"
    >
      <form onSubmit={handleSubmit(onSubmit)} data-testid="project-create-form" noValidate>
        {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        {customersQuery.isPending && <Spinner label="Cargando clientes…" />}
        <div className="space-y-4">
          <Field label="Cliente *" error={errors.customerId?.message}>
            <Select
              data-testid="project-customer-select"
              aria-invalid={errors.customerId ? true : undefined}
              {...register("customerId")}
            >
              <option value="">Seleccione…</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nombre del proyecto *" error={errors.name?.message}>
            <Input
              data-testid="project-name-input"
              aria-invalid={errors.name ? true : undefined}
              {...register("name")}
            />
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
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={isSubmitting || create.isPending} data-testid="project-create-submit">
              Crear proyecto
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
