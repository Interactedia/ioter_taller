"use client";
import {useSearchParams} from "next/navigation";
import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { FormDrawer } from "@/components/ui/form-drawer";
import { DateInput } from "@/components/ui/date-input";
import { formatDate, formatDateTime } from "@/lib/dates";
import { add, moneyText, pctOf, sub, vat16 } from "@/lib/money";
import { ArrowLeft } from "lucide-react";
import { Button, Field, Input, Alert, SuccessNote } from "@/components/ui/primitives";
import { Badge, Spinner } from "@/components/ui/table";
import { Meter, PageHeader, Panel, Stat } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import { ProductionTab } from "@/features/production/production-tab";
import { useProductionItems } from "@/features/production/hooks";
import { PaymentsTab } from "@/features/finance/payments-tab";
import { ExpensesTab } from "@/features/finance/expenses-tab";
import { TimeEntriesTab } from "@/features/production/time-entries-tab";
import { DocumentsTab } from "@/features/documents/documents-tab";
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
import { ApiErrorNotice } from "@/components/ui/error-notice";
import { fieldError } from "@/lib/api/errors";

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

const TRANSITIONS: Partial<Record<ProjectStatus, Partial<Record<ProjectStatus, "ADMIN_SUPERVISOR" | "ADMIN">>>> = {
  DRAFT: { ACTIVE: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  ACTIVE: { ON_HOLD: "ADMIN_SUPERVISOR", DELIVERED: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  ON_HOLD: { ACTIVE: "ADMIN_SUPERVISOR", CANCELLED: "ADMIN" },
  DELIVERED: { ACTIVE: "ADMIN", CLOSED: "ADMIN" },
  CLOSED: { ACTIVE: "ADMIN" },
  CANCELLED: {},
};

const REASON_REQUIRED: Partial<Record<ProjectStatus, true>> = {
  CANCELLED: true,
  CLOSED: true,
};

const TRANSITION_LABELS: Record<ProjectStatus, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activo",
  ON_HOLD: "En pausa",
  DELIVERED: "Entregado",
  CLOSED: "Cerrado",
  CANCELLED: "Cancelado",
};

const CRITICAL: Partial<Record<ProjectStatus, true>> = {
  CANCELLED: true,
  CLOSED: true,
};

function dateText(d: string | Record<string, never> | null): string {
  return formatDate(typeof d === "string" ? d : null);
}

function moneyDetailText(v: string | Record<string, never> | null): string {
  return typeof v === "string" ? `$${v}` : "Desconocido";
}

/** Presenta importes del contrato generado (string decimal o null = desconocido). */
function sumText(v: string | Record<string, never> | null): string {
  return typeof v === "string" ? moneyText(v) : "Desconocido";
}


type TabKey = "resumen" | "produccion" | "cobros" | "gastos" | "horas" | "documentos" | "historial";

/** Pestañas del expediente. Producción activa desde FE04; las demás
 *  llegan con FE05-FE07 (ADR-13 §6: sin enlaces falsos). */
const TABS: { key: TabKey; label: string; enabled: boolean }[] = [
  { key: "resumen", label: "Resumen", enabled: true },
  { key: "produccion", label: "Producción", enabled: true },
  { key: "cobros", label: "Cobros", enabled: true },
  { key: "gastos", label: "Gastos", enabled: true },
  { key: "horas", label: "Horas", enabled: true },
  { key: "documentos", label: "Documentos", enabled: true },
  { key: "historial", label: "Historial", enabled: true },
];

export function ProjectDetailView({ user, id }: { user: MeUser; id: string }) {
  const { data, isPending, isError, error } = useProjectDetail(user.id, id);
  const search=useSearchParams();
  const [tab, setTab] = useState<TabKey>(search.get("tab")==="cobros" && roleHasPermission(user.role,"payments:read")?"cobros":"resumen");

  if (isPending) return <Spinner />;
  if (isError || !data || typeof data !== "object") {
    return <ApiErrorNotice error={error} />;
  }

  const project = data as Project;
  const financial = isProjectFinancial(project);
  const canEditOperational = roleHasPermission(user.role, "projects:write-operational");
  const canEditFinancial = roleHasPermission(user.role, "projects:financial");
  const canTransition = roleHasPermission(user.role, "projects:transition");

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={
          <Link
            href="/projects"
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors duration-150"
          >
            <ArrowLeft size={14} aria-hidden />
            Volver a proyectos
          </Link>
        }
        title={project.name}
        titleTestId="project-detail-name"
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="bg-accent-soft text-accent-strong rounded-[4px] px-2 py-0.5 font-mono text-[12px] font-semibold">
              IOT-{project.folio}
            </span>
            <Badge tone={STATUS_TONES[project.status]} testId="project-detail-status">
              {STATUS_LABELS[project.status]}
            </Badge>
            <span className="text-muted-foreground text-sm">
              Entrega:{" "}
              <span className="text-foreground font-medium" data-testid="project-detail-due">
                {dateText(project.dueDate)}
              </span>
            </span>
          </span>
        }
      />

      {/* Avance general */}
      <section aria-label="Avance del proyecto" className="panel px-4 py-4">
        <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
          <div>
            <p className="text-muted-foreground text-[12px] font-semibold">Avance del proyecto</p>
            <p
              className="tnum text-accent-strong mt-1 text-[28px] leading-none font-semibold"
              data-testid="project-detail-progress"
            >
              {project.progress}%
            </p>
          </div>
          <Meter value={project.progress} className="min-w-48 flex-1" />
        </div>
      </section>

      {canTransition && (
        <Panel
          title="Acciones de estado"
          description="El backend valida cada transición contra la matriz de permisos."
          data-testid="project-transitions"
        >
          <TransitionActions
            project={project}
            role={user.role}
            enabled={canTransition}
            onGoToProduction={() => setTab("produccion")}
          />
        </Panel>
      )}

      {/* Pestañas del expediente; Historial exige projects:transition (backend) */}
      <nav
        aria-label="Secciones del expediente"
        data-testid="project-tabs"
        className="bg-background/95 sticky top-14 z-20 border-b border-border backdrop-blur lg:top-0"
      >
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
                className={`min-h-11 shrink-0 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                  tab === t.key
                    ? "border-accent text-foreground font-semibold"
                    : enabled
                      ? "text-muted-foreground hover:text-foreground border-transparent"
                      : "text-muted-foreground/40 cursor-not-allowed border-transparent"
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
        <div className="space-y-4">
          <FinancialSummarySection id={id} project={project} enabled={canEditFinancial} />
          {canEditOperational && (
            <EditProjectForm id={project.id} initial={{ name: project.name, dueDate: project.dueDate == null ? "" : String(project.dueDate).slice(0, 10) }} />
          )}
          {canEditFinancial && isProjectFinancial(project) && (
            <FinancialEditActions id={project.id} status={project.status} financial={project} />
          )}
          {!canEditOperational && !canEditFinancial && (
            <Alert severity="info">Su rol no permite editar este proyecto.</Alert>
          )}
        </div>
      )}

      {tab === "historial" && <HistorySection id={id} enabled={canTransition} />}
      {tab === "produccion" && (
        <ProductionTab projectId={project.id} user={user} projectStatus={project.status} />
      )}
      {tab === "cobros" && (
        <FinanceTabsBridge tab="cobros" projectId={project.id} user={user} />
      )}
      {tab === "gastos" && (
        <FinanceTabsBridge tab="gastos" projectId={project.id} user={user} />
      )}
      {tab === "horas" && <HoursTabBridge projectId={project.id} user={user} projectStatus={project.status} />}
      {tab === "documentos" && (
        <DocumentsTab
          projectId={project.id}
          canUpload={roleHasPermission(user.role, "expenses:write")}
          canDelete={roleHasPermission(user.role, "expenses:void")}
          projectStatusClosed={project.status === "CLOSED" || project.status === "CANCELLED"}
        />
      )}
      {tab !== "resumen" && tab !== "historial" && tab !== "produccion" && tab !== "cobros" && tab !== "gastos" && tab !== "horas" && tab !== "documentos" && (
        <Alert severity="info">Esta sección estará disponible próximamente.</Alert>
      )}
    </div>
  );
}

// ─── Resumen financiero (financial-summary real) ───

/** Puente FE05: decide permisos y resumen financiero (solo ADMIN/FINANCE) para
 *  las pestañas Cobros y Gastos; sin información financiera sin autorización. */
function FinanceTabsBridge({ tab, projectId, user }: { tab: "cobros" | "gastos"; projectId: string; user: MeUser }) {
  const canFinancial = roleHasPermission(user.role, "projects:financial");
  const summary = useProjectFinancialSummary(projectId, canFinancial);
  const financeData = canFinancial && summary.data ? summary.data : null;
  const canPayments = roleHasPermission(user.role, "payments:read");
  const canExpensesRead = roleHasPermission(user.role, "expenses:read");
  const canExpensesWrite = roleHasPermission(user.role, "expenses:write");
  const productionItems = useProductionItems(projectId, tab === "gastos" && roleHasPermission(user.role, "production:read"));

  if (tab === "cobros") {
    if (!canPayments) return <Alert severity="info">Su rol no permite consultar cobros.</Alert>;
    return (
      <PaymentsTab
        projectId={projectId}
        canWrite={roleHasPermission(user.role, "payments:write")}
        canVoid={roleHasPermission(user.role, "payments:void")}
        financialSummary={financeData ? { collected: financeData.collected, receivable: financeData.receivable } : null}
      />
    );
  }
  if (!canExpensesRead && !canExpensesWrite) {
    return <Alert severity="info">Su rol no permite consultar gastos.</Alert>;
  }
  if (!canExpensesRead) {
    // SUPERVISOR: registra su propio gasto (expenses:write); sin listados ni importes ajenos (ADR-03).
    return (
      <div className="space-y-4">
        <Alert severity="info">Su rol no permite consultar el listado de gastos ni importes; puede registrar un gasto propio.</Alert>
        <ExpensesTab
          projectId={projectId}
          canWrite
          canPay={false}
          canVoid={false}
          items={productionItems.data ?? []}
          financialSummary={null}
          hideList
        />
      </div>
    );
  }
  return (
    <ExpensesTab
      projectId={projectId}
      canWrite={canExpensesWrite}
      canPay={roleHasPermission(user.role, "expenses:pay")}
      canVoid={roleHasPermission(user.role, "expenses:void")}
      items={productionItems.data ?? []}
      financialSummary={financeData ? { expenseCost: financeData.expenseCost } : null}
    />
  );
}

/** Puente FE06: permisos de horas + costo laboral (solo ADMIN/FINANCE) para la pestaña Horas. */
function HoursTabBridge({ projectId, user, projectStatus }: { projectId: string; user: MeUser; projectStatus: ProjectStatus }) {
  const canRead = roleHasPermission(user.role, "time-entries:read");
  const canWrite = roleHasPermission(user.role, "time-entries:write");
  const canVoid = roleHasPermission(user.role, "time-entries:void");
  const canFinancial = roleHasPermission(user.role, "projects:financial");
  const summary = useProjectFinancialSummary(projectId, canFinancial);
  const laborCost = canFinancial && summary.data ? summary.data.laborCost : null;
  const productionItems = useProductionItems(projectId, roleHasPermission(user.role, "production:read"));

  const items = (productionItems.data as Array<{ id: string; name: string; stages?: Array<{ id: string; name: string }> }> | undefined ?? []).map((i) => ({
    id: i.id,
    name: i.name,
    stages: i.stages ?? [],
  }));

  if (!canRead && !canWrite) return <Alert severity="info">Su rol no permite consultar horas.</Alert>;
  if (!canRead) return <Alert severity="info">Su rol no permite consultar el listado de horas.</Alert>;

  const locked = projectStatus === "CLOSED" || projectStatus === "CANCELLED";
  return (
    <TimeEntriesTab
      projectId={projectId}
      items={items}
      canWrite={canWrite}
      canVoid={canVoid}
      laborCost={laborCost}
      projectLocked={locked}
    />
  );
}

function FinancialSummarySection({ id, project, enabled }: { id: string; project: Project; enabled: boolean }) {
  const { data, isPending, isError } = useProjectFinancialSummary(id, enabled);

  if (!enabled) return null;
  if (isPending) return <Spinner label="Cargando resumen financiero…" />;
  if (isError || !data) {
    return <Alert severity="warning">No se pudo cargar el resumen financiero.</Alert>;
  }

  // Valores derivados de presentación (backend ya entrega los campos; aquí solo se agrupan).
  const currentMarginPct = pctOf(data.currentDirectMarginAmount, data.saleAmount);
  const currentUtil = moneyText(data.currentDirectMarginAmount);
  const projectedUtil =
    data.projectedMarginAmount === null
      ? "Desconocido"
      : `$${data.projectedMarginAmount}${data.projectedMarginPct !== null ? ` (${data.projectedMarginPct}%)` : ""}`;
  const closed = project.status === "CLOSED";

  return (
    <div className="space-y-4" data-testid="financial-summary" aria-label="Rentabilidad">
      <Panel
        title="Rentabilidad"
        description="Costos, presupuesto y proyección. Distinto de cobranza: cobrado y saldo están en la pestaña Cobros."
        actions={
          <>
            <EditFinancialDrawerButton id={id} project={project} />
          </>
        }
      >
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {/* Presupuesto */}
          <SummaryItem label="Venta neta (presupuesto)" value={moneyText(data.saleAmount)} testId="summary-sale-amount" />
          <SummaryItem label="IVA de venta (presupuesto)" value={moneyText(data.saleTax)} />
          <SummaryItem label="Costo presupuestado" value={sumText(data.budgetAmount)} testId="summary-budget" />

          {/* Resultado actual */}
          <SummaryItem label="Gastos acumulados (costo)" value={moneyText(data.expenseCost)} />
          <SummaryItem label="Mano de obra (costo)" value={moneyText(data.laborCost)} />
          <SummaryItem label="Costo directo actual" value={moneyText(data.directCost)} testId="summary-direct-cost" />
          <SummaryItem label="Utilidad actual (provisional)" value={currentUtil} testId="summary-current-util" />
          <SummaryItem
            label="Margen actual (provisional)"
            value={currentMarginPct === null ? "Desconocido" : `${currentMarginPct}%`}
            testId="summary-current-margin"
          />

          {/* Proyección */}
          <SummaryItem
            label="Costo pendiente estimado"
            value={sumText(data.remainingCostEstimate)}
            testId="summary-remaining-estimate"
          />
          <SummaryItem label="Costo final proyectado" value={sumText(data.projectedCost)} testId="summary-projected-cost" />
          {closed ? (
            <SummaryItem label="Utilidad final" value={sumText(data.finalMarginAmount)} testId="summary-margin" emphasis />
          ) : (
            <SummaryItem label="Utilidad proyectada" value={projectedUtil} testId="summary-margin" emphasis />
          )}
        </div>
        <p className="text-muted-foreground mt-4 text-xs">
          Utilidad = venta neta − costo. No equivale a flujo de efectivo: cobros y saldo se consultan en la pestaña Cobros.
        </p>
      </Panel>
    </div>
  );
}

/** Acción visible de la sección Rentabilidad: abre la edición financiera en drawer. */
function EditFinancialDrawerButton({ id, project }: { id: string; project: Project }) {
  const [open, setOpen] = useState(false);
  if (!isProjectFinancial(project)) return null;
  const financial = project;
  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="financial-edit-open">
        Editar presupuesto
      </Button>
      <EditFinancialDrawer
        open={open}
        onClose={() => setOpen(false)}
        id={id}
        status={project.status}
        financial={financial}
      />
    </>
  );
}

function SummaryItem({
  label,
  value,
  testId,
  emphasis = false,
}: {
  label: string;
  value: string;
  testId?: string;
  emphasis?: boolean;
}) {
  const unknown = value === "Desconocido";
  return (
    <Stat
      label={label}
      value={
        <span className={unknown ? "text-muted-foreground text-[15px] font-medium italic" : undefined}>{value}</span>
      }
      testId={testId}
      emphasis={emphasis && !unknown}
    />
  );
}
// ─── Edición general (solo campos operativos) ───

function EditProjectForm({ id, initial }: { id: string; initial: { name: string; dueDate: string } }) {
  const update = useUpdateProject();
  const [open, setOpen] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<EditForm>({ resolver: zodResolver(editSchema), defaultValues: initial });
  const dueDate = watch("dueDate");

  async function onSubmit(values: EditForm) {
    await update.mutateAsync({ id, input: { name: values.name, dueDate: values.dueDate || undefined } });
    setOpen(false);
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} data-testid="project-edit-open">
        Editar proyecto
      </Button>
      <FormDrawer
        open={open}
        title="Editar proyecto"
        description="Nombre y fecha de entrega."
        onClose={() => setOpen(false)}
        onSubmit={handleSubmit(onSubmit)}
        busy={isSubmitting || update.isPending}
        submitLabel="Guardar cambios"
        error={update.isError ? <ApiErrorNotice error={update.error} /> : null}
      >
        <Field label="Nombre" error={fieldError(update.error, "name") ?? errors.name?.message}>
          <Input data-testid="project-edit-name" aria-invalid={errors.name ? true : undefined} {...register("name")} />
        </Field>
        <Field label="Fecha de entrega" error={fieldError(update.error, "dueDate") ?? errors.dueDate?.message}>
          <DateInput
            data-testid="project-edit-due"
            value={dueDate || ""}
            invalid={Boolean(errors.dueDate) || fieldError(update.error, "dueDate") != null}
            onChange={(iso) => setValue("dueDate", iso, { shouldValidate: true })}
          />
        </Field>
      </FormDrawer>
    </>
  );
}

// ─── Edición financiera (permiso projects:financial; drawer) ───

function FinancialEditActions({
  id,
  status,
  financial,
}: {
  id: string;
  status: ProjectStatus;
  financial: Extract<Project, { saleAmount: string }>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)} data-testid="financial-edit-open-panel">
        Actualizar costos pendientes
      </Button>
      <EditFinancialDrawer open={open} onClose={() => setOpen(false)} id={id} status={status} financial={financial} />
    </>
  );
}

function EditFinancialDrawer({
  open,
  onClose,
  id,
  status,
  financial,
}: {
  open: boolean;
  onClose: () => void;
  id: string;
  status: ProjectStatus;
  financial: Extract<Project, { saleAmount: string }>;
}) {
  const mutation = useUpdateProjectFinancial();
  const [saved, setSaved] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FinancialEditForm>({
    resolver: zodResolver(financialEditSchema),
    defaultValues: {
      saleAmount: typeof financial.saleAmount === "string" ? financial.saleAmount : "",
      saleTax: typeof financial.saleTax === "string" ? financial.saleTax : "",
      budgetAmount: typeof financial.budgetAmount === "string" ? financial.budgetAmount : "",
      remainingCostEstimate:
        typeof financial.remainingCostEstimate === "string" ? financial.remainingCostEstimate : "",
    },
  });
  const fields = {
    priceEditable: status === "DRAFT" || status === "ACTIVE",
    // D-U07-01: la estimación de costo restante también es editable en DELIVERED.
    estimateEditable: status === "ACTIVE" || status === "ON_HOLD" || status === "DELIVERED",
    note:
      status === "DRAFT" || status === "ACTIVE"
        ? "La venta y el IVA solo son editables mientras el proyecto está en borrador o activo."
        : status === "ON_HOLD"
          ? "Solo puede editarse la estimación de costo restante; la venta queda congelada."
          : status === "DELIVERED"
            ? "Proyecto entregado: solo puede actualizarse la estimación de costo restante."
            : "El proyecto está cerrado: no admite cambios financieros.",
  };

  async function onSubmit(values: FinancialEditForm) {
    setSaved(false);
    await mutation.mutateAsync({
      id,
      input: {
        ...(fields.priceEditable
          ? { saleAmount: values.saleAmount, saleTax: values.saleTax }
          : {}),
        ...(fields.estimateEditable ? { remainingCostEstimate: values.remainingCostEstimate } : {}),
        ...(fields.priceEditable ? { budgetAmount: values.budgetAmount } : {}),
      },
    });
    setSaved(true);
  }

  // Vista previa de utilidad y margen presupuestados (presentación, no regla de negocio).
  const sale = watch("saleAmount") ?? "";
  const tax = watch("saleTax") ?? "";
  const budget = watch("budgetAmount") ?? "";
  const previewUtil = sub(sale, budget);
  const previewMargin = pctOf(previewUtil ?? "", sale);
  const vatPreview = vat16(sale);

  const moneyPattern = { pattern: /^\d+(\.\d{1,2})?$/ } as const;

  return (
    <FormDrawer
      open={open}
      title="Edición financiera"
      description="Importe de venta, presupuesto y estimación de costo restante. El backend valida permisos y estado."
      onClose={() => {
        setSaved(false);
        onClose();
      }}
      onSubmit={handleSubmit(onSubmit)}
      busy={isSubmitting || mutation.isPending}
      submitLabel="Guardar cambios financieros"
      error={mutation.isError ? <ApiErrorNotice error={mutation.error} /> : null}
    >
      {fields.note && <Alert severity="info">{fields.note}</Alert>}
      {saved && (
        <SuccessNote data-testid="financial-edit-saved">Cambios financieros guardados.</SuccessNote>
      )}
      {fields.priceEditable && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Venta neta" error={fieldError(mutation.error, "saleAmount") ?? errors.saleAmount?.message}>
            <Input
              data-testid="financial-edit-sale-amount"
              inputMode="decimal"
              {...register("saleAmount", moneyPattern)}
              aria-invalid={errors.saleAmount ? true : undefined}
            />
          </Field>
          <Field
            label="IVA de venta"
            error={fieldError(mutation.error, "saleTax") ?? errors.saleTax?.message}
            hint="Automático 16% al editar la venta; ajustable manualmente."
          >
            <div className="flex gap-2">
              <Input
                data-testid="financial-edit-sale-tax"
                inputMode="decimal"
                className="flex-1"
                {...register("saleTax", moneyPattern)}
                aria-invalid={errors.saleTax ? true : undefined}
              />
              <Button
                type="button"
                variant="outline"
                title="Calcular IVA 16% sobre la venta neta"
                onClick={() => {
                  if (vatPreview !== null) {
                    setValue("saleTax", vatPreview, { shouldValidate: true, shouldDirty: true });
                  }
                }}
                data-testid="financial-edit-vat-16"
              >
                16%
              </Button>
            </div>
          </Field>
          <Field label="Presupuesto" error={fieldError(mutation.error, "budgetAmount") ?? errors.budgetAmount?.message} hint="Vacío = desconocido (no se modifica)">
            <Input
              data-testid="financial-edit-budget"
              inputMode="decimal"
              {...register("budgetAmount", moneyPattern)}
              aria-invalid={errors.budgetAmount ? true : undefined}
            />
          </Field>
        </div>
      )}
      {fields.estimateEditable && (
        <Field
          label="Costo pendiente estimado"
          error={fieldError(mutation.error, "remainingCostEstimate") ?? errors.remainingCostEstimate?.message}
          hint="Vacío = desconocido (no se modifica)"
        >
          <Input
            data-testid="financial-edit-remaining"
            inputMode="decimal"
            {...register("remainingCostEstimate", moneyPattern)}
            aria-invalid={errors.remainingCostEstimate ? true : undefined}
          />
        </Field>
      )}
      <div className="bg-muted/40 border-border rounded-md border px-3 py-3" data-testid="financial-preview">
        <p className="text-muted-foreground text-[12px] font-semibold">Vista previa presupuestada</p>
        <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-2">
          <div>
            <dt className="text-muted-foreground text-xs">Total con impuestos</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="preview-total">
              {moneyPreviewText(add(sale ?? "", tax ?? ""))}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Utilidad presupuestada</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="preview-util">
              {moneyPreviewText(previewUtil)}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground text-xs">Margen presupuestado</dt>
            <dd className="tnum text-[15px] font-semibold" data-testid="preview-margin">
              {previewMargin === null ? "Desconocido" : `${previewMargin}%`}
            </dd>
          </div>
        </dl>
      </div>
    </FormDrawer>
  );
}

function moneyPreviewText(v: string | null): string {
  if (v === null || v === "") return "Desconocido";
  return `$${v}`;
}


// ─── Transiciones de estado (matriz ADR-07; el backend decide) ───

function TransitionActions({
  project,
  role,
  enabled,
  onGoToProduction,
}: {
  project: Project;
  role: MeUser["role"];
  enabled: boolean;
  /** Lleva a la pestaña de Producción cuando el backend exige completar la producción. */
  onGoToProduction?: () => void;
}) {
  const transition = useTransitionProject();
  const [target, setTarget] = useState<ProjectStatus | null>(null);
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);

  const options = Object.entries(TRANSITIONS[project.status] ?? {}).filter(
    ([, who]) => (who === "ADMIN" ? role === "ADMIN" : role === "ADMIN" || role === "SUPERVISOR"),
  ) as [ProjectStatus, string][];

  if (!enabled || options.length === 0) {
    return <p className="text-muted-foreground text-sm">Sin acciones de estado disponibles para su rol.</p>;
  }

  const reasonNeeded =
    target !== null &&
    (REASON_REQUIRED[target] === true ||
      project.status === "CLOSED" ||
      (project.status === "DELIVERED" && target === "ACTIVE"));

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
      {transition.isError && <ApiErrorNotice error={transition.error} onAction={onGoToProduction} />}
      <div className="flex flex-wrap gap-2">
        {options.map(([status]) => (
          <Button
            key={status}
            variant="outline"
            onClick={() => start(status)}
            data-testid={`transition-to-${status}`}
            disabled={transition.isPending}
          >
            {TRANSITION_LABELS[status]}
          </Button>
        ))}
      </div>
      {target && (
        <div
          className="border-accent bg-accent-soft/40 space-y-3 rounded-md border-l-[3px] p-3"
          data-testid="transition-dialog"
        >
          <p className="text-sm font-medium">
            Cambiar estado a <strong>{TRANSITION_LABELS[target]}</strong>
            {confirming ? " — acción crítica, confirme para continuar." : "."}
          </p>
          {reasonNeeded && (
            <Field label="Motivo (obligatorio)" hint="Se registra en el historial de estados">
              <Input
                data-testid="transition-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
              />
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
            <Button
              variant="ghost"
              onClick={() => setTarget(null)}
              disabled={transition.isPending}
              data-testid="transition-cancel"
            >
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
    <Panel title="Historial de estados" description="Cambios de estado registrados del proyecto." data-testid="status-history">
      <ol className="space-y-0">
        {[...data].reverse().map((ev, index, arr) => (
          <li key={ev.id} className="relative flex gap-3 pb-4 last:pb-0">
            <span aria-hidden className="relative flex w-4 shrink-0 justify-center">
              <span className="bg-accent absolute top-1 h-2.5 w-2.5 rounded-full" />
              {index < arr.length - 1 && <span className="bg-border absolute top-3 bottom-0 w-px" />}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {ev.fromStatus
                  ? `${STATUS_LABELS[ev.fromStatus]} → ${STATUS_LABELS[ev.toStatus]}`
                  : `Creación (${STATUS_LABELS[ev.toStatus]})`}
              </p>
              <p className="text-muted-foreground tnum mt-0.5 text-xs">{formatDateTime(ev.createdAt)}</p>
              {ev.reason && <p className="text-muted-foreground mt-1 text-sm">Motivo: {ev.reason}</p>}
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
