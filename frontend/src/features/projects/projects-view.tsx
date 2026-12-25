"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FolderPlus } from "lucide-react";
import { Button, Field, Input, Select, Alert } from "@/components/ui/primitives";
import { FormDrawer } from "@/components/ui/form-drawer";
import { formatDate } from "@/lib/dates";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Meter, PageHeader, Panel, Toolbar } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useProjectList, useCreateProject, isProjectFinancial, type Project } from "./hooks";
import { useCustomerList } from "@/features/customers/hooks";
import { add, sub, pctOf, vat16 } from "@/lib/money";

const createSchema = z.object({
  customerId: z.string().uuid("Seleccione un cliente"),
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  saleAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)"),
  saleTax: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)"),
  budgetAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido (decimal no negativo)").optional().or(z.literal("")),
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
  return formatDate(typeof d === "string" ? d : null);
}

export function ProjectsView({ user, initialCustomerId }: { user: MeUser; initialCustomerId?: string }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [customerFilter, setCustomerFilter] = useState(initialCustomerId ?? "");
  const canCreate = roleHasPermission(user.role, "projects:create");
  const canSeeFinancial = roleHasPermission(user.role, "projects:financial");
  const { data, isPending, isError, error } = useProjectList(user.id, { q: query || undefined, customerId: customerFilter || undefined, limit: 50 });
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

      {customerFilter && (
        <div className="flex items-center gap-3 px-1" data-testid="projects-customer-filter">
          <Badge tone="info">Filtrado por cliente</Badge>
          <button
            type="button"
            onClick={() => setCustomerFilter("")}
            className="text-accent hover:text-accent-strong text-[13px] font-semibold underline underline-offset-4"
          >
            Quitar filtro
          </button>
        </div>
      )}

      {isPending && <Spinner />}
      {isError && <Alert severity="error">{errorText(error)}</Alert>}
      {!isPending && !isError && projects.length === 0 && (
        <EmptyState message="Sin proyectos todavía." testId="projects-empty" />
      )}
      {!isPending && !isError && projects.length > 0 && (
        <>
        <p className="text-muted-foreground px-1 pb-1 text-xs">
          * Provisional en proyectos no cerrados: costo directo acumulado contra venta neta; la utilidad final solo se
          determina al cierre.
        </p>
        <Table
          head={
            canSeeFinancial
              ? ["Folio", "Nombre", "Estado", "Entrega", "Avance", "Venta neta", "Costo directo", "Utilidad actual *", "Margen actual *"]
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
              {canSeeFinancial && isProjectFinancial(p) && (
                <>
                  <td className="tnum px-3 py-3">{money(p.saleAmount)}</td>
                  <td className="tnum px-3 py-3">{money(p.directCost)}</td>
                  <td className="tnum px-3 py-3 font-medium">{money(p.currentDirectMarginAmount)}</td>
                  <td className="tnum text-muted-foreground px-3 py-3">
                    {p.currentDirectMarginPct === null ? "—" : `${p.currentDirectMarginPct}%`}
                  </td>
                </>
              )}
              {canSeeFinancial && !isProjectFinancial(p) && <td className="px-3 py-3" colSpan={4} />}
            </tr>
          ))}
        </Table>
        </>
      )}
    </div>
  );
}

function NewProjectButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="projects-new-button">
        <FolderPlus size={16} aria-hidden />
        Nuevo proyecto
      </Button>
      <NewProjectForm open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function NewProjectForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateProject();
  const customersQuery = useCustomerList("", { limit: 100, active: true });
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { customerId: "", name: "", saleAmount: "", saleTax: "", budgetAmount: "", dueDate: "" },
  });

  // IVA 16% como asistencia de captura; ajustable manualmente. Vista previa presupuestada.
  const sale = watch("saleAmount") ?? "";
  const tax = watch("saleTax") ?? "";
  const budget = watch("budgetAmount") ?? "";
  const vatPreview = vat16(sale);
  const previewTotal = add(sale, tax);
  const previewUtil = sub(sale, budget);
  const previewMargin = pctOf(previewUtil ?? "", sale);

  const customers = (customersQuery.data as { items?: { id: string; name: string }[] } | undefined)?.items ?? [];

  async function onSubmit(values: CreateForm) {
    await create.mutateAsync({
      customerId: values.customerId,
      name: values.name,
      saleAmount: values.saleAmount,
      saleTax: values.saleTax,
      ...(values.budgetAmount ? { budgetAmount: values.budgetAmount } : {}),
      dueDate: values.dueDate || undefined,
    });
    onClose();
  }

  return (
    <FormDrawer
      open={open}
      title="Nuevo proyecto"
      description="El folio comercial se asigna al crear el proyecto."
      onClose={onClose}
      onSubmit={handleSubmit(onSubmit)}
      busy={isSubmitting || create.isPending}
      submitLabel="Crear proyecto"
      error={create.isError ? errorText(create.error) : null}
    >
      {customersQuery.isPending && <Spinner label="Cargando clientes…" />}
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
        <Input data-testid="project-name-input" aria-invalid={errors.name ? true : undefined} {...register("name")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Venta neta (MXN) *" error={errors.saleAmount?.message} hint="Decimal, sin IVA. Ej: 15000.00">
          <Input
            inputMode="decimal"
            data-testid="project-sale-amount"
            {...register("saleAmount", {
              onChange: (e) => {
                const v = vat16(e.target.value);
                if (v !== null) setValue("saleTax", v, { shouldValidate: true, shouldDirty: true });
              },
            })}
          />
        </Field>
        <Field label="Costo presupuestado (MXN)" error={undefined} hint="Opcional; vacío = desconocido">
          <Input inputMode="decimal" data-testid="project-budget" {...register("budgetAmount")} />
        </Field>
        <Field label="IVA de venta (MXN) *" error={errors.saleTax?.message} hint="Automático 16% al capturar la venta neta; ajustable manualmente.">
          <div className="flex gap-2">
            <Input inputMode="decimal" data-testid="project-sale-tax" className="flex-1" {...register("saleTax")} />
            <Button
              type="button"
              variant="outline"
              title="Calcular IVA 16% sobre la venta neta"
              onClick={() => {
                if (vatPreview !== null) setValue("saleTax", vatPreview, { shouldValidate: true, shouldDirty: true });
              }}
              data-testid="project-vat-16"
            >
              16%
            </Button>
          </div>
        </Field>
      </div>
      <div className="bg-muted/40 border-border rounded-md border px-3 py-3" data-testid="create-preview">
        <p className="text-muted-foreground text-[12px] font-semibold">Vista previa presupuestada</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
          <div>
            <dt className="text-muted-foreground text-xs">Total con impuestos</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="create-preview-total">
              {previewTotal === null ? "Desconocido" : `$${previewTotal}`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Utilidad presupuestada</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="create-preview-util">
              {previewUtil === null || previewUtil === "" ? "Desconocido" : `$${previewUtil}`}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Margen presupuestado</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="create-preview-margin">
              {previewMargin === null ? "Desconocido" : `${previewMargin}%`}
            </dd>
          </div>
        </dl>
      </div>
      <Field label="Fecha de entrega" error={errors.dueDate?.message}>
        <Input type="date" data-testid="project-due-date" {...register("dueDate")} />
      </Field>
    </FormDrawer>
  );
}
