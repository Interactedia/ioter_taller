"use client";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Ban,
  Check,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheck,
  Plus,
  RotateCcw,
  SkipForward,
} from "lucide-react";
import { Button, Field, Input, Select, Alert } from "@/components/ui/primitives";
import { Badge, EmptyState, Spinner } from "@/components/ui/table";
import { Meter, Panel } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import {
  useProductionItems,
  useTemplates,
  useCreateItem,
  useCancelItem,
  useStages,
  useCreateStage,
  useStageAction,
  useTasks,
  useCreateTask,
  useTaskAction,
  type ProductionItem,
  type ProductionStage,
  type ProductionTask,
} from "./hooks";

const ITEM_STATUS: Record<ProductionItem["status"], { label: string; tone: "info" | "success" | "danger" }> = {
  ACTIVE: { label: "Activa", tone: "info" },
  COMPLETED: { label: "Completada", tone: "success" },
  CANCELLED: { label: "Cancelada", tone: "danger" },
};

const STAGE_STATUS: Record<ProductionStage["status"], { label: string; tone: "neutral" | "info" | "warning" | "success" | "muted" }> = {
  PENDING: { label: "Pendiente", tone: "neutral" },
  IN_PROGRESS: { label: "En progreso", tone: "info" },
  BLOCKED: { label: "Bloqueada", tone: "warning" },
  COMPLETED: { label: "Completada", tone: "success" },
  SKIPPED: { label: "Omitida", tone: "muted" },
};

const TASK_STATUS: Record<ProductionTask["status"], { label: string; tone: "neutral" | "info" | "success" }> = {
  PENDING: { label: "Pendiente", tone: "neutral" },
  IN_PROGRESS: { label: "En progreso", tone: "info" },
  DONE: { label: "Hecha", tone: "success" },
};

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "ORIGIN_NOT_ALLOWED") return "Origen no autorizado.";
    if (code === "INVALID_PAYLOAD") return "Datos inválidos. Revise el formulario.";
    if (code === "REASON_REQUIRED") return "El motivo es obligatorio.";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

/** Pestaña Producción del expediente (FE04): jerarquía partida > etapa > tarea.
 *  El avance general lo calcula y expone el backend; la UI nunca lo recalcula. */
export function ProductionTab({ projectId, user, projectStatus }: { projectId: string; user: MeUser; projectStatus: string }) {
  const canWrite = roleHasPermission(user.role, "production:write");
  const canRead = roleHasPermission(user.role, "production:read");
  const items = useProductionItems(projectId, canRead);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  if (!canRead) {
    return <Alert severity="info">Su rol no permite consultar la producción.</Alert>;
  }
  if (items.isPending) return <Spinner label="Cargando partidas…" />;
  if (items.isError) return <Alert severity="error">{errorText(items.error)}</Alert>;

  const list = items.data ?? [];
  const locked = projectStatus === "DELIVERED" || projectStatus === "CLOSED" || projectStatus === "CANCELLED";

  return (
    <div className="space-y-4">
      {locked && (
        <Alert severity="info">
          Proyecto {projectStatus === "DELIVERED" ? "entregado" : "cerrado o cancelado"}: producción en solo lectura.
        </Alert>
      )}
      {canWrite && !locked && <CreateItemForm projectId={projectId} />}
      {list.length === 0 ? (
        <EmptyState
          message="Sin partidas todavía. Cree la primera partida para iniciar la fabricación."
          testId="production-empty"
        />
      ) : (
        <ul className="space-y-3">
          {list.map((item) => (
            <li key={item.id}>
              <ItemCard
                item={item}
                canWrite={canWrite && !locked}
                expanded={selectedItemId === item.id}
                onToggle={() => setSelectedItemId(selectedItemId === item.id ? null : item.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Crear partida (con selección de plantilla) ───

const createItemSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  weight: z.number().int().min(1, "Peso entero positivo"),
  templateId: z.string().optional(),
});
type CreateItemForm = z.infer<typeof createItemSchema>;

function CreateItemForm({ projectId }: { projectId: string }) {
  const create = useCreateItem(projectId);
  const templates = useTemplates();
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CreateItemForm>({
    resolver: zodResolver(createItemSchema),
    defaultValues: { name: "", weight: 1, templateId: "" },
  });

  async function onSubmit(values: CreateItemForm) {
    await create.mutateAsync({
      name: values.name,
      weight: values.weight,
      templateId: values.templateId || undefined,
    });
    reset();
    setOpen(false);
  }

  if (!open) {
    return (
      <div>
        {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        <Button variant="outline" onClick={() => setOpen(true)} data-testid="production-new-item">
          <Plus size={16} aria-hidden />
          Nueva partida
        </Button>
      </div>
    );
  }

  return (
    <Panel
      className="max-w-2xl"
      title="Nueva partida"
      description="Nombre, peso relativo y plantilla de fabricación."
      bodyClassName="space-y-4"
    >
      <form onSubmit={handleSubmit(onSubmit)} data-testid="production-item-form" noValidate>
        {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
        <div className="space-y-4">
          <Field label="Nombre" error={errors.name?.message}>
            <Input data-testid="production-item-name" {...register("name")} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Peso relativo" error={errors.weight?.message} hint="Entero positivo; define el avance ponderado">
              <Input
                data-testid="production-item-weight"
                type="number"
                min={1}
                {...register("weight", { valueAsNumber: true })}
              />
            </Field>
            <Field
              label="Plantilla de fabricación"
              error={errors.templateId?.message}
              hint="Opcional: copia sus etapas a la partida"
            >
              <Select data-testid="production-item-template" {...register("templateId")}>
                <option value="">Sin plantilla</option>
                {(templates.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" busy={create.isPending} data-testid="production-item-submit">
              Crear partida
            </Button>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </div>
      </form>
    </Panel>
  );
}

// ─── Tarjeta de partida con barra de avance ───

function ItemCard({
  item,
  canWrite,
  expanded,
  onToggle,
}: {
  item: ProductionItem;
  canWrite: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const cancel = useCancelItem(item.projectId);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const status = ITEM_STATUS[item.status];

  async function doCancel() {
    await cancel.mutateAsync({ id: item.id, reason: reason.trim() });
    setCancelOpen(false);
    setReason("");
  }

  return (
    <section
      className="panel border-accent/35 overflow-hidden border-l-[3px]"
      data-testid={`production-item-${item.id}`}
    >
      <div className="flex flex-wrap items-center gap-3 p-4">
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left" aria-expanded={expanded}>
          <div className="flex flex-wrap items-center gap-2">
            {expanded ? (
              <ChevronDown size={16} className="text-muted-foreground shrink-0" aria-hidden />
            ) : (
              <ChevronRight size={16} className="text-muted-foreground shrink-0" aria-hidden />
            )}
            <span className="font-semibold" data-testid="production-item-name-label">
              {item.name}
            </span>
            <Badge tone={status.tone}>{status.label}</Badge>
            <span className="text-muted-foreground font-mono text-xs">peso {item.weight}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <Meter value={item.progress} className="max-w-xs flex-1" />
            <span className="tnum text-sm font-semibold" data-testid={`item-progress-${item.id}`}>
              {item.progress}%
            </span>
          </div>
        </button>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={onToggle} aria-expanded={expanded} data-testid={`item-toggle-${item.id}`}>
            {expanded ? "Ocultar etapas" : "Ver etapas"}
          </Button>
          {canWrite && item.status === "ACTIVE" && !cancelOpen && (
            <Button variant="outline" onClick={() => setCancelOpen(true)} data-testid={`item-cancel-${item.id}`}>
              Cancelar partida
            </Button>
          )}
        </div>
      </div>
      {cancelOpen && (
        <div className="border-t p-4" data-testid={`item-cancel-form-${item.id}`}>
          {cancel.isError && <Alert severity="error">{errorText(cancel.error)}</Alert>}
          <Field label="Motivo de cancelación (obligatorio)">
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
              data-testid="item-cancel-reason"
            />
          </Field>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              variant="danger"
              busy={cancel.isPending}
              disabled={!reason.trim()}
              onClick={() => void doCancel()}
              data-testid="item-cancel-submit"
            >
              Cancelar partida
            </Button>
            <Button variant="ghost" onClick={() => setCancelOpen(false)}>
              Volver
            </Button>
          </div>
        </div>
      )}
      {item.status === "CANCELLED" && item.cancellationReason && (
        <p className="text-muted-foreground border-t px-4 py-2 text-sm">Motivo: {item.cancellationReason}</p>
      )}
      {expanded && <StageList itemId={item.id} projectId={item.projectId} canWrite={canWrite} />}
    </section>
  );
}

// ─── Etapas ordenadas y expandibles ───

function StageList({ itemId, projectId, canWrite }: { itemId: string; projectId: string; canWrite: boolean }) {
  const stages = useStages(itemId, projectId);
  const [expandedStageId, setExpandedStageId] = useState<string | null>(null);

  if (stages.isPending) return <Spinner label="Cargando etapas…" />;
  if (stages.isError)
    return (
      <div className="border-t p-4">
        <Alert severity="error">{errorText(stages.error)}</Alert>
      </div>
    );

  const list = stages.data ?? [];

  return (
    <div className="border-t space-y-2 p-4" data-testid={`stages-of-${itemId}`}>
      {list.length === 0 ? (
        <p className="text-muted-foreground text-sm">Sin etapas en esta partida.</p>
      ) : (
        <ol className="space-y-2">
          {list.map((stage) => (
            <li key={stage.id}>
              <StageCard
                stage={stage}
                projectId={projectId}
                canWrite={canWrite}
                expanded={expandedStageId === stage.id}
                onToggle={() => setExpandedStageId(expandedStageId === stage.id ? null : stage.id)}
              />
            </li>
          ))}
        </ol>
      )}
      {canWrite && <AddStageForm projectId={projectId} itemId={itemId} />}
    </div>
  );
}

function AddStageForm({ projectId, itemId }: { projectId: string; itemId: string }) {
  const create = useCreateStage(projectId, itemId);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [weight, setWeight] = useState("1");
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    const w = Number(weight);
    if (!name.trim() || !Number.isInteger(w) || w < 1) {
      setError("Nombre requerido y peso entero positivo.");
      return;
    }
    try {
      await create.mutateAsync({ name: name.trim(), weight: w });
      setName("");
      setWeight("1");
      setOpen(false);
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)} data-testid={`add-stage-${itemId}`}>
        <Plus size={16} aria-hidden />
        Agregar etapa
      </Button>
    );
  return (
    <div className="space-y-3 rounded-md border p-3" data-testid={`add-stage-form-${itemId}`}>
      {error && <Alert severity="error">{error}</Alert>}
      <div className="grid gap-3 sm:grid-cols-[1fr_110px]">
        <Input
          placeholder="Nombre de la etapa"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={200}
          data-testid={`stage-name-${itemId}`}
        />
        <Input
          placeholder="Peso"
          type="number"
          min={1}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          data-testid={`stage-weight-${itemId}`}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button busy={create.isPending} onClick={() => void submit()}>
          Crear etapa
        </Button>
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancelar
        </Button>
      </div>
    </div>
  );
}

function StageCard({
  stage,
  projectId,
  canWrite,
  expanded,
  onToggle,
}: {
  stage: ProductionStage;
  projectId: string;
  canWrite: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const action = useStageAction(projectId);
  const status = STAGE_STATUS[stage.status];
  const [dialog, setDialog] = useState<null | "progress" | "block" | "skip" | "complete" | "reopen">(null);
  const [progress, setProgress] = useState(String(stage.progress));
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    const currentDialog = dialog;
    if (!currentDialog) return;
    try {
      if (currentDialog === "progress") {
        const p = Number(progress);
        if (!Number.isInteger(p) || p < 0 || p > 100) {
          setError("Avance entero entre 0 y 100.");
          return;
        }
        await action.mutateAsync({ stageId: stage.id, action: "progress", input: { progress: p } });
      } else if (currentDialog === "block") {
        await action.mutateAsync({ stageId: stage.id, action: "status", input: { status: "BLOCKED", reason: reason.trim() } });
      } else if (currentDialog === "skip") {
        await action.mutateAsync({ stageId: stage.id, action: "status", input: { status: "SKIPPED", reason: reason.trim() } });
      } else if (currentDialog === "complete") {
        await action.mutateAsync({ stageId: stage.id, action: "status", input: { status: "COMPLETED" } });
      } else if (currentDialog === "reopen") {
        await action.mutateAsync({ stageId: stage.id, action: "reopen", input: { reason: reason.trim() } });
      }
      setDialog(null);
      setReason("");
      setProgress("");
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="bg-muted/50 rounded-lg border" data-testid={`stage-${stage.id}`}>
      <div className="flex flex-wrap items-center gap-2 p-3">
        <button type="button" onClick={onToggle} className="min-w-0 flex-1 text-left" aria-expanded={expanded}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="bg-surface text-muted-foreground tnum flex h-6 w-6 items-center justify-center rounded-[4px] border border-border font-mono text-xs">
              {stage.position}
            </span>
            <span className="font-semibold">{stage.name}</span>
            <Badge tone={status.tone}>{status.label}</Badge>
            <span className="text-muted-foreground font-mono text-xs">peso {stage.weight}</span>
            {(stage.status === "BLOCKED" || stage.status === "SKIPPED") && (
              <span className="text-muted-foreground text-xs">
                Motivo: {stage.status === "BLOCKED" ? stage.blockReason : stage.skipReason}
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center gap-3">
            <Meter value={stage.progress} className="max-w-xs flex-1" />
            <span className="tnum text-sm font-semibold" data-testid={`stage-progress-${stage.id}`}>
              {stage.progress}%
            </span>
          </div>
        </button>
        <Button variant="ghost" onClick={onToggle} data-testid={`stage-toggle-${stage.id}`}>
          {expanded ? "Ocultar" : "Tareas"}
        </Button>
      </div>

      {canWrite &&
        (stage.status === "COMPLETED" || stage.status === "BLOCKED" || stage.status === "SKIPPED" ? (
          <div className="flex flex-wrap gap-2 px-3 pb-3" data-testid={`stage-actions-${stage.id}`}>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("reopen");
                setReason("");
              }}
              data-testid={`stage-reopen-btn-${stage.id}`}
            >
              <RotateCcw size={15} aria-hidden />
              Reabrir
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 px-3 pb-3" data-testid={`stage-actions-${stage.id}`}>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("progress");
                setProgress("");
              }}
              data-testid={`stage-progress-btn-${stage.id}`}
            >
              Avance
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("complete");
                setReason("");
              }}
              data-testid={`stage-complete-btn-${stage.id}`}
            >
              <Check size={15} aria-hidden />
              Completar
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("block");
                setReason("");
              }}
              data-testid={`stage-block-btn-${stage.id}`}
            >
              <Ban size={15} aria-hidden />
              Bloquear
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("skip");
                setReason("");
              }}
              data-testid={`stage-skip-btn-${stage.id}`}
            >
              <SkipForward size={15} aria-hidden />
              Omitir
            </Button>
          </div>
        ))}

      {dialog && (
        <div
          key={`${dialog}-${stage.progress}`}
          className="space-y-3 border-t p-3"
          data-testid={`stage-dialog-${stage.id}`}
        >
          {error && <Alert severity="error">{error}</Alert>}
          {dialog === "progress" && (
            <Field label="Avance (0-100)">
              <Input
                type="number"
                min={0}
                max={100}
                value={progress}
                onChange={(e) => setProgress(e.target.value)}
                data-testid="stage-progress-input"
              />
            </Field>
          )}
          {(dialog === "block" || dialog === "skip" || dialog === "reopen") && (
            <Field label="Motivo (obligatorio)">
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                data-testid="stage-reason-input"
              />
            </Field>
          )}
          {dialog === "complete" && (
            <p className="text-sm">Completar exige todas las tareas hechas; el backend lo verifica.</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button busy={action.isPending} onClick={() => void run()} data-testid="stage-dialog-apply">
              {dialog === "progress"
                ? "Registrar avance"
                : dialog === "complete"
                  ? "Completar etapa"
                  : dialog === "block"
                    ? "Bloquear etapa"
                    : dialog === "skip"
                      ? "Omitir etapa"
                      : "Reabrir etapa"}
            </Button>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {expanded && <TaskList stage={stage} projectId={projectId} canWrite={canWrite} />}
    </div>
  );
}

// ─── Tareas dentro de la etapa ───

function TaskList({ stage, projectId, canWrite }: { stage: ProductionStage; projectId: string; canWrite: boolean }) {
  const tasks = useTasks(stage.id, projectId, stage.status !== "COMPLETED" && stage.status !== "SKIPPED");
  const create = useCreateTask(projectId, stage.id);
  const taskAction = useTaskAction(projectId);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);

  const list = tasks.data ?? [];
  const pendingMandatory = list.filter((t) => t.status !== "DONE");

  async function addTask() {
    setError(null);
    if (!title.trim()) {
      setError("El título es requerido.");
      return;
    }
    try {
      await create.mutateAsync({ title: title.trim() });
      setTitle("");
    } catch (e) {
      setError(errorText(e));
    }
  }

  async function toggleDone(task: ProductionTask) {
    setError(null);
    try {
      await taskAction.mutateAsync({
        taskId: task.id,
        action: "status",
        input: { status: task.status === "DONE" ? "PENDING" : "DONE" },
      });
    } catch (e) {
      setError(errorText(e));
    }
  }

  return (
    <div className="border-t space-y-3 p-3" data-testid={`tasks-of-${stage.id}`}>
      {tasks.isPending ? (
        <Spinner label="Cargando tareas…" />
      ) : tasks.isError ? (
        <Alert severity="error">{errorText(tasks.error)}</Alert>
      ) : list.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Sin tareas.{" "}
          {stage.status === "COMPLETED" || stage.status === "SKIPPED"
            ? "Etapa sin tareas pendientes."
            : "Sin tareas registradas."}
        </p>
      ) : (
        <ul className="space-y-1">
          {list.map((task) => {
            const ts = TASK_STATUS[task.status];
            return (
              <li
                key={task.id}
                className="bg-surface flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-border px-3 py-2"
                data-testid={`task-${task.id}`}
              >
                <Badge tone={ts.tone}>{ts.label}</Badge>
                <span className={`min-w-0 flex-1 text-sm ${task.status === "DONE" ? "text-muted-foreground line-through" : ""}`}>
                  {task.title}
                </span>
                {task.completedAt && <span className="text-muted-foreground text-xs">· completada</span>}
                {canWrite && (stage.status === "PENDING" || stage.status === "IN_PROGRESS") && (
                  <button
                    type="button"
                    onClick={() => void toggleDone(task)}
                    className="border-border text-foreground hover:border-accent hover:text-accent inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-semibold transition-colors duration-150"
                    data-testid={`task-toggle-${task.id}`}
                  >
                    {task.status === "DONE" ? (
                      <Circle size={16} aria-hidden />
                    ) : (
                      <CircleCheck size={16} aria-hidden />
                    )}
                    {task.status === "DONE" ? "Reabrir" : "Marcar hecha"}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 0 && pendingMandatory.length > 0 && (
        <p className="text-warning text-xs" data-testid={`tasks-pending-${stage.id}`}>
          {pendingMandatory.length} tarea(s) pendiente(s): no se puede completar la etapa hasta terminarlas.
        </p>
      )}
      {canWrite && (stage.status === "PENDING" || stage.status === "IN_PROGRESS") && (
        <div className="space-y-2" data-testid={`add-task-${stage.id}`}>
          {error && <Alert severity="error">{error}</Alert>}
          {create.isError && <Alert severity="error">{errorText(create.error)}</Alert>}
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[200px] flex-1">
              <Field label="Nueva tarea">
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={200}
                  data-testid={`task-title-${stage.id}`}
                />
              </Field>
            </div>
            <Button busy={create.isPending} onClick={() => void addTask()} data-testid={`task-add-${stage.id}`}>
              <Plus size={16} aria-hidden />
              Agregar tarea
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
