"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button, Field, Input, Alert } from "@/components/ui/primitives";
import { Badge, Spinner } from "@/components/ui/table";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { useProjectDetail, useUpdateProject, isProjectFinancial, type Project } from "./hooks";

const editSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  dueDate: z.string(),
});

type EditForm = z.infer<typeof editSchema>;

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

function dateText(d: string | Record<string, never> | null): string {
  return typeof d === "string" ? d : "—";
}

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function ProjectDetailView({ user, id }: { user: MeUser; id: string }) {
  const { data, isPending, isError, error } = useProjectDetail(user.id, id);

  if (isPending) return <Spinner />;
  if (isError || !data || typeof data !== "object") {
    return <Alert severity="error">{errorText(error) || "No se pudo cargar el proyecto."}</Alert>;
  }

  const project = data as Project;
  const financial = isProjectFinancial(project);
  const canEditOperational = roleHasPermission(user.role, "projects:write-operational");
  const canEditFinancial = roleHasPermission(user.role, "projects:financial");

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-muted-foreground tnum text-sm">IOT-{project.folio}</p>
          <h1 className="text-2xl font-semibold" data-testid="project-detail-name">{project.name}</h1>
          <div className="mt-1">
            <Badge tone={STATUS_TONES[project.status]}>{STATUS_LABELS[project.status]}</Badge>
          </div>
        </div>
        <Link href="/projects" className="text-primary text-sm hover:underline">
          ← Volver a proyectos
        </Link>
      </header>

      <section className="bg-surface rounded-lg border p-4">
        <dl className="grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground text-sm">Avance</dt>
            <dd className="mt-1 font-medium tnum" data-testid="project-detail-progress">{project.progress}%</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-sm">Inicio</dt>
            <dd className="mt-1 font-medium">{dateText(project.startDate)}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-sm">Entrega</dt>
            <dd className="mt-1 font-medium" data-testid="project-detail-due">{dateText(project.dueDate)}</dd>
          </div>
          {financial && (
            <>
              <div>
                <dt className="text-muted-foreground text-sm">Venta neta</dt>
                <dd className="mt-1 font-medium tnum" data-testid="project-detail-sale">${project.saleAmount}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">IVA de venta</dt>
                <dd className="mt-1 font-medium tnum">${project.saleTax}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-sm">Saldo pendiente</dt>
                <dd className="mt-1 font-medium tnum" data-testid="project-detail-receivable">${project.receivable}</dd>
              </div>
            </>
          )}
        </dl>
      </section>

      {canEditOperational && (
        <EditProjectForm id={project.id} initial={{ name: project.name, dueDate: dateText(project.dueDate) }} />
      )}
      {!canEditOperational && !canEditFinancial && (
        <Alert severity="info">Su rol no permite editar este proyecto.</Alert>
      )}
    </div>
  );
}

function EditProjectForm({ id, initial }: { id: string; initial: { name: string; dueDate: string } }) {
  const update = useUpdateProject();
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
      input: { name: values.name, dueDate: values.dueDate || undefined },
    });
    setSaved(true);
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="bg-surface space-y-4 rounded-lg border p-4" data-testid="project-edit-form" noValidate>
      <h2 className="font-medium">Editar proyecto</h2>
      {update.isError && <Alert severity="error">{errorText(update.error)}</Alert>}
      {saved && (
        <Alert severity="info" data-testid="project-edit-saved">
          Cambios guardados.
        </Alert>
      )}
      <Field label="Nombre" error={errors.name?.message}>
        <Input data-testid="project-edit-name" aria-invalid={errors.name ? true : undefined} {...register("name")} />
      </Field>
      <Field label="Fecha de entrega" error={errors.dueDate?.message}>
        <Input type="date" data-testid="project-edit-due" {...register("dueDate")} />
      </Field>
      <Button type="submit" busy={isSubmitting || update.isPending} data-testid="project-edit-submit">
        Guardar cambios
      </Button>
    </form>
  );
}
