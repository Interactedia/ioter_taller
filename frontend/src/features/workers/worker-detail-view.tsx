"use client";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import { Button, Field, Input, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { PageHeader, Panel } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import {
  useDeactivateWorker,
  useUpdateWorker,
  useWorkerDetail,
  useWorkerRates,
  useCreateWorkerRate,
  type WorkerRate,
} from "./hooks";

const editSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  specialty: z.string().max(200, "Máximo 200 caracteres"),
});
type EditForm = z.infer<typeof editSchema>;

const rateSchema = z.object({
  hourlyRate: z.string().regex(/^\d+(\.\d{1,4})?$/, "Tarifa inválida (decimal, hasta 4 decimales)"),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
});
type RateForm = z.infer<typeof rateSchema>;

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if ((error as { status?: number }).status === 403) return "Su rol no permite esta operación.";
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

export function WorkerDetailView({ user, id }: { user: MeUser; id: string }) {
  const canEdit = roleHasPermission(user.role, "workers:write");
  const canDeactivate = roleHasPermission(user.role, "workers:deactivate");
  const canSeeRates = roleHasPermission(user.role, "worker-rates:read");
  const canWriteRates = roleHasPermission(user.role, "worker-rates:write");
  const { data, isPending, isError, error } = useWorkerDetail(user.id, id);

  const deactivate = useDeactivateWorker();
  const [deactivateError, setDeactivateError] = useState<string | null>(null);

  if (isPending) return <Spinner />;
  if (isError || !data || typeof data !== "object") {
    return <Alert severity="error">{errorText(error) || "No se pudo cargar el trabajador."}</Alert>;
  }

  const worker = data as {
    id: string; name: string; specialty: string | null; active: boolean;
  };

  async function doDeactivate() {
    setDeactivateError(null);
    try {
      await deactivate.mutateAsync(worker.id);
    } catch (e) {
      setDeactivateError(errorText(e));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link
            href="/workers"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors duration-150"
          >
            <ArrowLeft size={14} aria-hidden />
            Volver a trabajadores
          </Link>
        }
        title={worker.name}
        titleTestId="worker-detail-name"
        description="Ficha del trabajador, edición y tarifas por hora."
        actions={worker.active ? <Badge tone="success">Activo</Badge> : <Badge tone="muted">Inactivo</Badge>}
      />

      <Panel title="Datos del trabajador">
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground text-[12px] font-semibold">Especialidad</dt>
            <dd className="mt-1 font-medium" data-testid="worker-detail-specialty">
              {worker.specialty ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-[12px] font-semibold">Estado</dt>
            <dd className="mt-1 font-medium" data-testid="worker-detail-active">
              {worker.active ? "Activo" : "Inactivo (conserva historial)"}
            </dd>
          </div>
        </dl>
      </Panel>

      {canEdit ? (
        <EditWorkerForm
          id={worker.id}
          initial={{ name: worker.name, specialty: worker.specialty ?? "" }}
        />
      ) : (
        <Alert severity="info">Su rol no permite editar trabajadores.</Alert>
      )}

      {canDeactivate && worker.active && (
        <Panel title="Desactivar trabajador" description="Conserva su historial de horas y tarifas; no se elimina.">
          {deactivateError && <Alert severity="error">{deactivateError}</Alert>}
          <Button
            variant="danger"
            busy={deactivate.isPending}
            onClick={() => void doDeactivate()}
            data-testid="worker-deactivate"
          >
            Desactivar trabajador
          </Button>
        </Panel>
      )}

      {canSeeRates ? (
        <RatesPanel workerId={worker.id} canWrite={canWriteRates} />
      ) : (
        <Alert severity="info" data-testid="worker-rates-forbidden">
          Las tarifas por hora no están disponibles para su rol.
        </Alert>
      )}
    </div>
  );
}

function EditWorkerForm({ id, initial }: { id: string; initial: { name: string; specialty: string } }) {
  const update = useUpdateWorker();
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
        specialty: values.specialty || undefined,
      },
    });
    setSaved(true);
  }

  return (
    <Panel className="max-w-xl" title="Editar trabajador" bodyClassName="space-y-4">
      <form onSubmit={handleSubmit(onSubmit)} data-testid="worker-edit-form" noValidate>
        {update.isError && <Alert severity="error">{errorText(update.error)}</Alert>}
        {saved && <SuccessNote data-testid="worker-edit-saved">Cambios guardados.</SuccessNote>}
        <div className="space-y-4">
          <Field label="Nombre" error={errors.name?.message}>
            <Input data-testid="worker-edit-name" aria-invalid={errors.name ? true : undefined} {...register("name")} />
          </Field>
          <Field label="Especialidad" error={errors.specialty?.message}>
            <Input data-testid="worker-edit-specialty" {...register("specialty")} />
          </Field>
          <Button type="submit" busy={isSubmitting || update.isPending} data-testid="worker-edit-submit">
            Guardar cambios
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function RatesPanel({ workerId, canWrite }: { workerId: string; canWrite: boolean }) {
  const rates = useWorkerRates(workerId, workerId, true);
  const [error, setError] = useState<string | null>(null);

  const list = rates.data ?? [];
  const sorted = [...list].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

  return (
    <Panel
      title="Tarifas por hora"
      description="Histórico inmutable; el backend aplica la tarifa vigente en la fecha trabajada."
      bodyClassName="space-y-4"
    >
      {error && <Alert severity="error">{error}</Alert>}
      {canWrite && <NewRateForm workerId={workerId} />}
      {rates.isError && (
        <Alert severity="error">{errorText(rates.error)}</Alert>
      )}
      {rates.isPending && <Spinner label="Cargando tarifas…" />}
      {!rates.isPending && !rates.isError && sorted.length === 0 && (
        <EmptyState message="Sin tarifas registradas." testId="worker-rates-empty" />
      )}
      {sorted.length > 0 && (
        <Table head={["Vigencia desde", "Tarifa / hora"]}>
          {sorted.map((r) => (
            <tr key={r.id} className="border-border border-t">
              <td className="tnum px-3 py-2 text-sm" data-testid="worker-rate-from">{r.effectiveFrom.slice(0, 10)}</td>
              <td className="tnum px-3 py-2 text-sm font-semibold" data-testid="worker-rate-amount">${r.hourlyRate.replace(/0+$/, "").replace(/\.$/, "")}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function NewRateForm({ workerId }: { workerId: string }) {
  const create = useCreateWorkerRate(workerId);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const today = new Date().toISOString().slice(0, 10);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<RateForm>({
    resolver: zodResolver(rateSchema),
    defaultValues: { hourlyRate: "", effectiveFrom: today },
  });

  async function onSubmit(values: RateForm) {
    setError(null);
    try {
      await create.mutateAsync({ effectiveFrom: values.effectiveFrom, hourlyRate: values.hourlyRate });
      reset();
      setOpen(false);
      setCreated(true);
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {error && <Alert severity="error">{error}</Alert>}
        {created && <SuccessNote data-testid="worker-rate-created">Tarifa registrada.</SuccessNote>}
        <Button variant="outline" onClick={() => { setCreated(false); setOpen(true); }} data-testid="worker-rates-new">
          Registrar tarifa
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} data-testid="worker-rate-form" noValidate className="space-y-4">
      {error && <Alert severity="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tarifa por hora (MXN)" error={errors.hourlyRate?.message}>
          <Input data-testid="worker-rate-input" inputMode="decimal" {...register("hourlyRate")} />
        </Field>
        <Field label="Vigencia desde" error={errors.effectiveFrom?.message}>
          <Input data-testid="worker-rate-effective" type="date" {...register("effectiveFrom")} />
        </Field>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={create.isPending || isSubmitting} data-testid="worker-rate-submit">
          Guardar tarifa
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </form>
  );
}
