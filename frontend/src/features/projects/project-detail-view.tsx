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
import { ProductionTab } from "@/features/production/production-tab";
import {
  useProjectDetail,
  useUpdateProject,
  useUpdateProjectFinancial,
  useProjectFinancialSummary,
  useTransitionProject,
  useProjectStatusEvents,
  isProjectFinancial,
  type Project,
  type ProjectStatus,
} from "./hooks";

const editSchema = z.object({
  name: z.string().min(1, "El nombre es requerido").max(200, "Máximo 200 caracteres"),
  dueDate: z.string(),
});

type EditForm = z.infer<typeof editSchema>;

const financialEditSchema = z.object({
  saleAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").optional(),
  saleTax: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").optional(),
  budgetAmount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").optional(),
  remainingCostEstimate: z.string().regex(/^\d+(\.\d{1,2})?$/, "Importe inválido").optional(),
});

type FinancialEditForm = z.infer<typeof financialEditSchema>;

const STATUS_TONES: Record<ProjectStatus, "neutral" | "info" | "warning" | "success" | "danger" | "muted"> = {
  DRAFT: "neutral",
  ACTIVE: "info",
  ON_HOLD: "warning",
  DELIVERED: "success",
  CLOSED: "muted",
  CANCELLED: "danger",
};

const STATUS_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activo",
  ON_HOLD: "En pausa",
  DELIVERED: "Entregado",
  CLOSED: "Cerrado",
  CANCELLED: "Cancelado",
};

/** Espejo de la matriz ADR-07 del backend (proyectos.service.ts). El backend
 *  conserva la decisión definitiva; aquí solo se ofrecen acciones plausibles. */
const TRANSITIONS: Partial<Record<ProjectStatus, Partial<Record<ProjectStatus, "ADMIN_SUPERVISOR" | "ADMIN">>>> = {
  DRAFT: { ACTIVE: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  ACTIVE: { ON_HOLD: "ADMIN_SUPERVISOR", DELIVERED: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  ON_HOLD: { ACTIVE: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  DELIVERED: { CLOSED: "ADMIN", ACTIVE: "ADMIN" },
  CLOSED: { DELIVERED: "ADMIN" },
};

const REASON_REQUIRED: Partial<Record<ProjectStatus, true>> = {
  CANCELLED: true,
  ON_HOLD: true,
};

const TRANSITION_LABELS: Record<ProjectStatus, string> = {
  ...STATUS_LABELS,
};

/** Estados críticos que siempre piden confirmación explícita. */
const CRITICAL: Partial<Record<ProjectStatus, true>> = {
  CANCELLED: true,
  CLOSED: true,
};

function dateText(d: string | Record<string, never> | null): string {
  return typeof d === "string" ? d.slice(0, 10) : "—";
}

function moneyText(v: string | Record<string, never> | null): string {
  return typeof v === "string" ? `$${v}` : "Desconocido";
}

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "NOT_AUTHENTICATED") return "Su sesión expiró. Vuelva a iniciar sesión.";
    if (code === "CSRF_INVALID") return "Token inválido. Recargue la página.";
    if (code === "FORBIDDEN") return "Su rol no permite esta acción.";
    if (code === "PROJECT_IMMUTABLE") return "El proyecto está cerrado o cancelado: no admite cambios.";
    if (code === "PROJECT_FINANCIAL_LOCKED") return "En un proyecto entregado solo se puede actualizar la estimación de costo restante.";
    if (code === "INVALID_TRANSITION") return "La transición no está permitida para el estado actual.";
    if (code === "REASON_REQUIRED") return "El motivo es obligatorio para esta transición.";
    if (code === "PRODUCTION_INCOMPLETE") return "La producción no cumple las condiciones para esta transición.";
    if (code === "SALE_BELOW_COLLECTED") return "El total contratado no puede quedar por debajo de lo cobrado.";
  }
  return "Error inesperado. Inténtelo de nuevo.";
}

type TabKey = "resumen" | "produccion" | "cobros" | "gastos" | "horas" | "documentos" | "historial";

/** Pestañas del expediente. Producción activa desde FE04; las demás
 *  llegan con FE05-FE07 (ADR-13 §6: sin enlaces falsos). */
const TABS: { key: TabKey; label: string; enabled: boolean }[] = [
  { key: "resumen", label: "Resumen", enabled: true },
  { key: "produccion", label: "Producción", enabled: true },
  { key: "cobros", label: "Cobros", enabled: false },
  { key: "gastos", label: "Gastos", enabled: false },
  { key: "horas", label: "Horas", enabled: false },
  { key: "documentos", label: "Documentos", enabled: false },
  { key: "historial", label: "Historial", enabled: true },
];

export function ProjectDetailView({ user, id }: { user: MeUser; id: string }) {
  const { data, isPending, isError, error } = useProjectDetail(user.id, id);
  const [tab, setTab] = useState<TabKey>("resumen");

  if (isPending) return <Spinner />;
  if (isError || !data || typeof data !== "object") {
    return <Alert severity="error">{errorText(error) || "No se pudo cargar el proyecto."}</Alert>;
  }

  const project = data as Project;
  const financial = isProjectFinancial(project);
  const canEditOperational = roleHasPermission(user.role, "projects:write-operational");
  const canEditFinancial = roleHasPermission(user.role, "projects:financial");
  const canTransition = roleHasPermission(user.role, "projects:transition");

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-muted-foreground tnum text-sm">IOT-{project.folio}</p>
          <h1 className="text-2xl font-semibold" data-testid="project-detail-name">{project.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONES[project.status]} testId="project-detail-status">{STATUS_LABELS[project.status]}</Badge>
            <span className="text-muted-foreground text-sm">Entrega: <span className="font-medium text-foreground" data-testid="project-detail-due">{dateText(project.dueDate)}</span></span>
          </div>
        </div>
        <Link href="/projects" className="text-primary text-sm hover:underline">
          ← Volver a proyectos
        </Link>
      </header>

      {/* Avance general: barra + porcentaje */}
      <section aria-label="Avance del proyecto">
        <div className="flex items-center gap-3">
          <div className="bg-muted h-2 flex-1 overflow-hidden rounded-full">
            <div className="bg-primary h-full rounded-full transition-all" style={{ width: `${Math.min(100, Math.max(0, project.progress))}%` }} />
          </div>
          <span className="tnum text-sm font-medium" data-testid="project-detail-progress">{project.progress}%</span>
        </div>
      </section>

      {canTransition && (
        <section className="bg-surface rounded-lg border p-4" data-testid="project-transitions">
          <h2 className="mb-3 font-medium">Acciones de estado</h2>
          <TransitionActions project={project} role={user.role} enabled={canTransition} />
        </section>
      )}

      {/* Pestañas del expediente; Historial exige projects:transition (backend) */}
      <nav aria-label="Secciones del expediente" className="border-b" data-testid="project-tabs">
        <div className="flex gap-1 overflow-x-auto">
          {TABS.map((t) => {
            const enabled = t.enabled && (t.key !== "historial" || canTransition);
            return (
              <button
                key={t.key}
                type="button"
                disabled={!enabled}
                onClick={() => enabled && setTab(t.key)}
                aria-current={tab === t.key ? "page" : undefined}
                className={`min-h-11 whitespace-nowrap border-b-2 px-3 text-sm font-medium transition-colors ${
                  tab === t.key
                    ? "border-primary text-primary"
                    : enabled
                      ? "text-muted-foreground border-transparent hover:text-foreground"
                      : "text-muted-foreground/40 border-transparent cursor-not-allowed"
                }`}
                data-testid={`project-tab-${t.key}`}
                title={enabled ? undefined : "Disponible próximamente"}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      </nav>

      {tab === "resumen" && (
        <>
          <FinancialSummarySection id={id} project={project} enabled={canEditFinancial} />
          {canEditOperational && (
            <EditProjectForm id={project.id} initial={{ name: project.name, dueDate: dateText(project.dueDate) }} />
          )}
          {canEditFinancial && financial && (
            <EditFinancialForm id={project.id} status={project.status} financial={project} />
          )}
          {!canEditOperational && !canEditFinancial && (
            <Alert severity="info">Su rol no permite editar este proyecto.</Alert>
          )}
        </>
      )}

      {tab === "historial" && <HistorySection id={id} enabled={canTransition} />}
      {tab === "produccion" && (
        <ProductionTab projectId={project.id} user={user} projectStatus={project.status} />
      )}
      {tab !== "resumen" && tab !== "historial" && tab !== "produccion" && (
        <Alert severity="info">Esta sección estará disponible próximamente.</Alert>
      )}
    </div>
  );
}

// ─── Resumen financiero (financial-summary real) ───

function FinancialSummarySection({ id, project, enabled }: { id: string; project: Project; enabled: boolean }) {
  const { data, isPending, isError } = useProjectFinancialSummary(id, enabled);

  if (!enabled) return null;
  if (isPending) return <Spinner label="Cargando resumen financiero…" />;
  if (isError || !data) {
    return <Alert severity="warning">No se pudo cargar el resumen financiero.</Alert>;
  }

  return (
    <section className="bg-surface rounded-lg border p-4" data-testid="financial-summary">
      <h2 className="mb-3 font-medium">Resumen financiero</h2>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SummaryItem label="Venta neta" value={moneyText(data.saleAmount)} testId="summary-sale-amount" />
        <SummaryItem label="IVA de venta" value={moneyText(data.saleTax)} />
        <SummaryItem label="Total contratado" value={moneyText(data.saleTotal)} testId="summary-sale-total" />
        <SummaryItem label="Cobrado" value={moneyText(data.collected)} testId="summary-collected" />
        <SummaryItem label="Saldo pendiente" value={moneyText(data.receivable)} testId="summary-receivable" />
        <SummaryItem label="Presupuesto" value={moneyText(data.budgetAmount)} testId="summary-budget" />
        <SummaryItem label="Costo directo" value={moneyText(data.directCost)} testId="summary-direct-cost" />
        <SummaryItem label="Costo restante estimado" value={moneyText(data.remainingCostEstimate)} testId="summary-remaining-estimate" />
        <SummaryItem label="Costo proyectado" value={moneyText(data.projectedCost)} testId="summary-projected-cost" />
        {project.status === "CLOSED" ? (
          <SummaryItem label="Margen final" value={moneyText(data.finalMarginAmount)} testId="summary-margin" />
        ) : (
          <SummaryItem
            label="Margen proyectado"
            value={
              data.projectedMarginAmount === null
                ? "Desconocido"
                : `$${data.projectedMarginAmount}${data.projectedMarginPct !== null ? ` (${data.projectedMarginPct}%)` : ""}`
            }
            testId="summary-margin"
          />
        )}
      </dl>
    </section>
  );
}

function SummaryItem({ label, value, testId }: { label: string; value: string; testId?: string }) {
  const unknown = value === "Desconocido";
  return (
    <div>
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className={`mt-1 font-medium tnum ${unknown ? "text-muted-foreground italic" : ""}`} data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

// ─── Edición general (solo campos operativos) ───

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
    await update.mutateAsync({ id, input: { name: values.name, dueDate: values.dueDate || undefined } });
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

// ─── Edición financiera (endpoint /financial; campos según estado) ───

/** En DELIVERED el backend solo acepta remainingCostEstimate (D-U07-01);
 *  en CLOSED/CANCELLED no admite cambios financieros. */
function financialFieldsForStatus(status: ProjectStatus): {
  priceEditable: boolean;
  estimateEditable: boolean;
  note: string | null;
} {
  if (status === "CLOSED" || status === "CANCELLED") {
    return { priceEditable: false, estimateEditable: false, note: "El proyecto está cerrado o cancelado: no admite cambios financieros." };
  }
  if (status === "DELIVERED") {
    return { priceEditable: false, estimateEditable: true, note: "Proyecto entregado: solo se puede actualizar la estimación de costo restante." };
  }
  return { priceEditable: true, estimateEditable: true, note: null };
}

function EditFinancialForm({
  id,
  status,
  financial,
}: {
  id: string;
  status: ProjectStatus;
  financial: Extract<Project, { saleAmount: string }>;
}) {
  const fields = financialFieldsForStatus(status);
  const mutation = useUpdateProjectFinancial();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FinancialEditForm>({
    resolver: zodResolver(financialEditSchema),
    defaultValues: {
      saleAmount: typeof financial.saleAmount === "string" ? financial.saleAmount : "",
      saleTax: typeof financial.saleTax === "string" ? financial.saleTax : "",
      budgetAmount: typeof financial.budgetAmount === "string" ? financial.budgetAmount : "",
      remainingCostEstimate: typeof financial.remainingCostEstimate === "string" ? financial.remainingCostEstimate : "",
    },
  });

  async function onSubmit(values: FinancialEditForm) {
    setSaved(false);
    // Solo se envían los campos editables en el estado actual; el backend
    // rechazaría la solicitud completa si llegara un campo bloqueado.
    const input: Record<string, string> = {};
    if (fields.priceEditable) {
      if (values.saleAmount) input.saleAmount = values.saleAmount;
      if (values.saleTax) input.saleTax = values.saleTax;
      if (values.budgetAmount) input.budgetAmount = values.budgetAmount;
    }
    if (fields.estimateEditable && values.remainingCostEstimate) {
      input.remainingCostEstimate = values.remainingCostEstimate;
    }
    await mutation.mutateAsync({ id, input });
    setSaved(true);
  }

  if (!fields.priceEditable && !fields.estimateEditable) {
    return (
      <section className="bg-surface rounded-lg border p-4">
        <h2 className="font-medium">Edición financiera</h2>
        <Alert severity="info" data-testid="financial-edit-locked">{fields.note}</Alert>
      </section>
    );
  }

  const moneyPattern = { pattern: /^\d+(\.\d{1,2})?$/ } as const;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="bg-surface space-y-4 rounded-lg border p-4" data-testid="financial-edit-form" noValidate>
      <h2 className="font-medium">Edición financiera</h2>
      {fields.note && <Alert severity="info">{fields.note}</Alert>}
      {mutation.isError && <Alert severity="error">{errorText(mutation.error)}</Alert>}
      {saved && <Alert severity="info" data-testid="financial-edit-saved">Cambios financieros guardados.</Alert>}
      {fields.priceEditable && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Venta neta" error={errors.saleAmount?.message}>
            <Input data-testid="financial-edit-sale-amount" inputMode="decimal" {...register("saleAmount", moneyPattern)} aria-invalid={errors.saleAmount ? true : undefined} />
          </Field>
          <Field label="IVA de venta" error={errors.saleTax?.message}>
            <Input data-testid="financial-edit-sale-tax" inputMode="decimal" {...register("saleTax", moneyPattern)} aria-invalid={errors.saleTax ? true : undefined} />
          </Field>
          <Field label="Presupuesto" error={errors.budgetAmount?.message} hint="Vacío = desconocido (no se modifica)">
            <Input data-testid="financial-edit-budget" inputMode="decimal" {...register("budgetAmount", moneyPattern)} aria-invalid={errors.budgetAmount ? true : undefined} />
          </Field>
        </div>
      )}
      {fields.estimateEditable && (
        <Field label="Estimación de costo restante" error={errors.remainingCostEstimate?.message} hint="Vacío = desconocido (no se modifica)">
          <Input data-testid="financial-edit-remaining" inputMode="decimal" {...register("remainingCostEstimate", moneyPattern)} aria-invalid={errors.remainingCostEstimate ? true : undefined} />
        </Field>
      )}
      <Button type="submit" busy={isSubmitting || mutation.isPending} data-testid="financial-edit-submit">
        Guardar cambios financieros
      </Button>
    </form>
  );
}

// ─── Transiciones de estado (matriz ADR-07; el backend decide) ───

function TransitionActions({ project, role, enabled }: { project: Project; role: MeUser["role"]; enabled: boolean }) {
  const transition = useTransitionProject();
  const [target, setTarget] = useState<ProjectStatus | null>(null);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);

  const options = Object.entries(TRANSITIONS[project.status] ?? {}).filter(
    ([, who]) => who === "ADMIN" ? role === "ADMIN" : role === "ADMIN" || role === "SUPERVISOR",
  ) as [ProjectStatus, string][];

  if (!enabled || options.length === 0) {
    return <p className="text-muted-foreground text-sm">Sin acciones de estado disponibles para su rol.</p>;
  }

  const reasonNeeded = target !== null && (REASON_REQUIRED[target] === true || project.status === "CLOSED" || (project.status === "DELIVERED" && target === "ACTIVE"));

  function start(status: ProjectStatus) {
    setTarget(status);
    setReason("");
    setConfirming(CRITICAL[status] === true);
  }

  async function execute() {
    if (!target) return;
    await transition.mutateAsync({ id: project.id, input: { status: target, reason: reason.trim() || undefined } });
    setTarget(null);
  }

  return (
    <div className="space-y-3">
      {transition.isError && <Alert severity="error">{errorText(transition.error)}</Alert>}
      <div className="flex flex-wrap gap-2">
        {options.map(([status]) => (
          <Button key={status} variant="outline" onClick={() => start(status)} data-testid={`transition-to-${status}`} disabled={transition.isPending}>
            {TRANSITION_LABELS[status]}
          </Button>
        ))}
      </div>
      {target && (
        <div className="space-y-3 rounded-md border p-3" data-testid="transition-dialog">
          <p className="text-sm font-medium">
            Cambiar estado a <strong>{TRANSITION_LABELS[target]}</strong>
            {confirming ? " — acción crítica, confirme para continuar." : "."}
          </p>
          {reasonNeeded && (
            <Field label="Motivo (obligatorio)" hint="Se registra en el historial de estados">
              <Input data-testid="transition-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            </Field>
          )}
          <div className="flex flex-wrap gap-2">
            {confirming && (
              <Button variant="danger" onClick={() => void execute()} busy={transition.isPending} data-testid="transition-confirm">
                Confirmar
              </Button>
            )}
            {!confirming && (
              <Button onClick={() => void execute()} busy={transition.isPending} data-testid="transition-confirm">
                Aplicar
              </Button>
            )}
            <Button variant="ghost" onClick={() => setTarget(null)} disabled={transition.isPending} data-testid="transition-cancel">
              Cancelar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Historial de estados (contrato real; sin eventos inventados) ───

function HistorySection({ id, enabled }: { id: string; enabled: boolean }) {
  const { data, isPending, isError } = useProjectStatusEvents(id, enabled);
  if (!enabled) return <Alert severity="info">Su rol no permite consultar el historial de estados.</Alert>;
  if (isPending) return <Spinner label="Cargando historial…" />;
  if (isError) return <Alert severity="warning">No se pudo cargar el historial.</Alert>;
  if (!data || data.length === 0) return <Alert severity="info">Sin eventos de estado registrados.</Alert>;
  return (
    <section className="bg-surface rounded-lg border p-4" data-testid="status-history">
      <h2 className="mb-3 font-medium">Historial de estados</h2>
      <ol className="space-y-3">
        {[...data].reverse().map((ev) => (
          <li key={ev.id} className="text-sm">
            <span className="font-medium">
              {ev.fromStatus ? `${STATUS_LABELS[ev.fromStatus]} → ${STATUS_LABELS[ev.toStatus]}` : `Creación (${STATUS_LABELS[ev.toStatus]})`}
            </span>
            <span className="text-muted-foreground"> · {dateText(ev.createdAt)}</span>
            {ev.reason && <p className="text-muted-foreground mt-0.5">Motivo: {ev.reason}</p>}
          </li>
        ))}
      </ol>
    </section>
  );
}
