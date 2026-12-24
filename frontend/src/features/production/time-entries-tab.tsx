"use client";
import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ban, CircleCheck, Plus } from "lucide-react";
import { Button, Field, Input, Select, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner, Table } from "@/components/ui/table";
import { Stat, Panel } from "@/components/ui/ds";
import { useProjectTimeEntries, useCreateTimeEntry, useVoidTimeEntry, useWorkerList, type TimeEntry } from "@/features/workers/hooks";

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "ORIGIN_NOT_ALLOWED") return "Origen no autorizado.";
    if (code === "INVALID_PAYLOAD") return "Datos inválidos. Revise el formulario.";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
    if ((error as { status?: number }).status === 403) return "Su rol no permite esta operación.";
    if ((error as { status?: number }).status === 409) {
      const message = (error as { message?: string }).message;
      return message ?? "Conflicto: el registro excede el límite diario o el estado cambió.";
    }
    const message = (error as { message?: string }).message;
    if (message) return message;
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

function minutesText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function newClientRequestId(): string {
  return crypto.randomUUID();
}

/** Pestaña Horas del expediente (FE06). Totales y costo laboral los calcula el
 *  backend; la UI solo muestra lo que recibe. Idempotencia por clientRequestId. */
export function TimeEntriesTab({
  projectId,
  items,
  canWrite,
  canVoid,
  laborCost,
  projectLocked,
}: {
  projectId: string;
  /** Partidas activas del proyecto para la asociación opcional (id, nombre, etapas). */
  items: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }>;
  canWrite: boolean;
  canVoid: boolean;
  /** Costo laboral del resumen financiero; null para roles no autorizados. */
  laborCost: string | null;
  projectLocked: boolean;
}) {
  const entries = useProjectTimeEntries(projectId, { limit: 100 }, true);
  const voidEntry = useVoidTimeEntry(projectId);
  const [voidTarget, setVoidTarget] = useState<TimeEntry | null>(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [voided, setVoided] = useState<string | null>(null);

  const list = entries.data?.items ?? [];
  const liveMinutes = useMemo(
    () => list.filter((e) => !e.voidedAt).reduce((acc, e) => acc + e.minutes, 0),
    [list],
  );

  const workerOptions = useWorkerOptions();
  const canSeeCost = laborCost !== null;

  async function doVoid() {
    if (!voidTarget || !reason.trim()) return;
    setActionError(null);
    try {
      await voidEntry.mutateAsync({ id: voidTarget.id, reason: reason.trim() });
      setVoided("Registro de horas anulado. El costo laboral se recalculó en el backend.");
      setVoidTarget(null);
      setReason("");
    } catch (e) {
      setActionError(errorText(e));
    }
  }

  if (entries.isPending) return <Spinner label="Cargando horas…" />;
  if (entries.isError) return <Alert severity="error">{errorText(entries.error)}</Alert>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2" data-testid="time-entries-summary">
        <Stat label="Horas trabajadas (vigentes)" value={minutesText(liveMinutes)} emphasis testId="time-entries-total" />
        {canSeeCost && (
          <Stat label="Costo laboral vigente" value={`$${laborCost}`} testId="time-entries-labor-cost" />
        )}
      </div>

      {canWrite && !projectLocked && (
        <CreateTimeEntryForm projectId={projectId} items={items} workerOptions={workerOptions} />
      )}
      {canWrite && projectLocked && (
        <Alert severity="info">El proyecto está cerrado o cancelado; no admite nuevos registros de horas.</Alert>
      )}

      {voided && <SuccessNote data-testid="time-entry-voided-note">{voided}</SuccessNote>}

      {list.length === 0 ? (
        <EmptyState message="Sin registros de horas." testId="time-entries-empty" />
      ) : (
        <>
          <Table head={["Fecha", "Trabajador", "Duración", "Partida / etapa", "Notas", canSeeCost ? "Costo" : "", "Estado", ""]}>
            {list.map((e) => (
              <tr key={e.id} className="border-border border-t">
                <td className="tnum px-3 py-2 text-sm">{e.workedOn.slice(0, 10)}</td>
                <td className="px-3 py-2 text-sm" data-testid="time-entry-worker">{workerOptions.get(e.workerId) ?? "—"}</td>
                <td className="tnum px-3 py-2 text-sm font-semibold">{minutesText(e.minutes)}</td>
                <td className="px-3 py-2 text-sm">{itemStageLabel(e, items)}</td>
                <td className="text-muted-foreground max-w-[16rem] truncate px-3 py-2 text-sm" title={e.notes ?? undefined}>{e.notes ?? "—"}</td>
                {canSeeCost && (
                  <td className="tnum px-3 py-2 text-sm" data-testid="time-entry-labor-cost">
                    {e.voidedAt ? "—" : `$${e.laborCost}`}
                  </td>
                )}
                <td className="px-3 py-2">
                  {e.voidedAt ? <Badge tone="danger">Anulado</Badge> : <Badge tone="success">Vigente</Badge>}
                </td>
                <td className="px-3 py-2 text-right">
                  {canVoid && !e.voidedAt && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setVoidTarget(e);
                        setReason("");
                        setActionError(null);
                      }}
                      data-testid={`time-entry-void-${e.id}`}
                    >
                      <Ban size={14} aria-hidden />
                      Anular
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
          <p className="text-muted-foreground px-3 pb-3 pt-1 text-xs">
            {list.filter((e) => !e.voidedAt).length} registro(s) vigente(s) de {list.length}.
          </p>
        </>
      )}

      {voidTarget && (
        <Panel className="max-w-xl" title="Anular registro de horas" description="Motivo obligatorio; el movimiento se conserva (no se elimina)." bodyClassName="space-y-3">
          {actionError && <Alert severity="error">{actionError}</Alert>}
          <Field label="Motivo de anulación (obligatorio)">
            <Input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} data-testid="time-entry-void-reason" />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button variant="danger" busy={voidEntry.isPending} disabled={!reason.trim()} onClick={() => void doVoid()} data-testid="time-entry-void-submit">
              Anular registro
            </Button>
            <Button variant="ghost" onClick={() => setVoidTarget(null)}>
              Volver
            </Button>
          </div>
        </Panel>
      )}
    </div>
  );
}

function itemStageLabel(e: TimeEntry, items: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }>): string {
  // El tipo generado declara itemId/stageId como Record<string, never> | null; en runtime son uuid|string|null.
  const itemId = e.itemId as string | null;
  const stageId = e.stageId as string | null;
  const item = itemId ? items.find((i) => i.id === itemId) : undefined;
  if (!item) return "—";
  const stage = stageId ? item.stages.find((s) => s.id === stageId) : undefined;
  return stage ? `${item.name} / ${stage.name}` : item.name;
}

/** Opciones de trabajadores para el selector; nombres e ids del catálogo. */
function useWorkerOptions(): Map<string, string> {
  const workers = useWorkerList("catalog", { active: true, limit: 200 });
  return useMemo(() => {
    const map = new Map<string, string>();
    const items = (workers.data as { items?: Array<{ id: string; name: string }> } | undefined)?.items ?? [];
    for (const w of items) map.set(w.id, w.name);
    return map;
  }, [workers.data]);
}

const createSchema = z.object({
  workerId: z.string().uuid("Seleccione un trabajador"),
  workedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida"),
  hours: z.string().regex(/^\d{1,2}$/, "Horas inválidas"),
  minutes: z.string().regex(/^\d{1,2}$/, "Minutos inválidos"),
  itemId: z.string().optional(),
  stageId: z.string().optional(),
  notes: z.string().max(500).optional(),
});
type CreateForm = z.infer<typeof createSchema>;

function CreateTimeEntryForm({
  projectId,
  items,
  workerOptions,
}: {
  projectId: string;
  items: Array<{ id: string; name: string; stages: Array<{ id: string; name: string }> }>;
  workerOptions: Map<string, string>;
}) {
  const create = useCreateTimeEntry(projectId);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { workerId: "", workedOn: today, hours: "", minutes: "0", itemId: "", stageId: "", notes: "" },
  });

  const selectedItemId = watch("itemId");

  const selectedItem = items.find((i) => i.id === selectedItemId);
  const totalMinutes = (() => {
    const h = parseInt(watch("hours") || "0", 10) || 0;
    const m = parseInt(watch("minutes") || "0", 10) || 0;
    return h * 60 + m;
  })();

  async function onSubmit(values: CreateForm) {
    setError(null);
    const total = (parseInt(values.hours || "0", 10) || 0) * 60 + (parseInt(values.minutes || "0", 10) || 0);
    if (total < 1) {
      setError("Registre al menos 1 minuto de trabajo.");
      return;
    }
    try {
      await create.mutateAsync({
        clientRequestId: newClientRequestId(),
        workerId: values.workerId,
        workedOn: values.workedOn,
        minutes: total,
        itemId: values.itemId || undefined,
        stageId: values.stageId || undefined,
        notes: values.notes || undefined,
      });
      reset({ workerId: "", workedOn: today, hours: "", minutes: "0", itemId: "", stageId: "", notes: "" });
      setCreated("Horas registradas. El costo laboral y el resumen se recalcularon en el backend.");
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!open) {
    return (
      <div className="space-y-2">
        {error && <Alert severity="error">{error}</Alert>}
        {created && <SuccessNote data-testid="time-entry-created-note">{created}</SuccessNote>}
        <Button variant="outline" onClick={() => { setCreated(null); setOpen(true); }} data-testid="time-entries-new">
          <Plus size={16} aria-hidden />
          Registrar horas
        </Button>
      </div>
    );
  }

  return (
    <Panel className="max-w-2xl" title="Registrar horas" description="Trabajador, fecha y duración; la tarifa la aplica el backend." bodyClassName="space-y-4">
      <form onSubmit={handleSubmit(onSubmit)} data-testid="time-entry-form" noValidate>
        {error && <Alert severity="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Trabajador *" error={errors.workerId?.message}>
            <Select data-testid="time-entry-worker-input" {...register("workerId")}>
              <option value="">Seleccione…</option>
              {[...workerOptions.entries()].map(([id, name]) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Fecha trabajada" error={errors.workedOn?.message}>
            <Input data-testid="time-entry-workedon" type="date" max={today} {...register("workedOn")} />
          </Field>
          <Field label="Horas" error={errors.hours?.message} hint="0–23">
            <Input data-testid="time-entry-hours" inputMode="numeric" {...register("hours")} />
          </Field>
          <Field label="Minutos" error={errors.minutes?.message} hint="0–59">
            <Input data-testid="time-entry-minutes" inputMode="numeric" {...register("minutes")} />
          </Field>
          <Field label="Partida" hint="Opcional">
            <Select data-testid="time-entry-item" {...register("itemId")}>
              <option value="">Sin partida</option>
              {items.map((i) => (
                <option key={i.id} value={i.id}>{i.name}</option>
              ))}
            </Select>
          </Field>
          {selectedItem && selectedItem.stages.length > 0 && (
            <Field label="Etapa" hint="Opcional">
              <Select data-testid="time-entry-stage" {...register("stageId")}>
                <option value="">Sin etapa</option>
                {selectedItem.stages.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Notas" error={errors.notes?.message} hint="Opcional">
            <Input data-testid="time-entry-notes" {...register("notes")} />
          </Field>
        </div>
        <p className="text-muted-foreground mt-3 text-xs">
          Total a registrar: <span className="tnum font-semibold">{minutesText(totalMinutes)}</span> (máximo 1440 min/día por trabajador, validado por el backend)
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit" busy={create.isPending || isSubmitting} data-testid="time-entry-submit">
            <CircleCheck size={16} aria-hidden />
            Registrar horas
          </Button>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
        </div>
      </form>
    </Panel>
  );
}
