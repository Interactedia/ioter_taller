"use client";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarClock } from "lucide-react";
import { Alert } from "@/components/ui/primitives";
import { Badge, Spinner } from "@/components/ui/table";
import { Meter, Panel, Stat } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import {
  useDashboardFinance,
  useDashboardOperations,
  useDashboardWorkforce,
  type DashboardFinance,
  type DashboardOperations,
  type DashboardWorkforce,
} from "./hooks";

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Borrador",
  ACTIVE: "Activo",
  ON_HOLD: "En pausa",
  DELIVERED: "Entregado",
  CLOSED: "Cerrado",
  CANCELLED: "Cancelado",
};

const STATUS_TONES: Record<string, "neutral" | "info" | "warning" | "success" | "danger" | "muted"> = {
  DRAFT: "neutral",
  ACTIVE: "info",
  ON_HOLD: "warning",
  DELIVERED: "success",
  CLOSED: "muted",
  CANCELLED: "danger",
};

function money(n: string): string {
  return `$${n}`;
}

function hours(minutes: string): string {
  return `${minutes} min`;
}

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
  }
  return "No se pudieron cargar los indicadores.";
}

/** Grid de KPIs: ancho fluido, evita cuadrícula rígida de tarjetas iguales. */
function KpiGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">{children}</dl>;
}

function OperationsSection({ user, query }: { user: MeUser; query: ReturnType<typeof useDashboardOperations> }) {
  const data = query.data as DashboardOperations | undefined;
  const active: number = data ? (data.countsByStatus["ACTIVE"] ?? 0) : 0;
  return (
    <Panel
      title="Operaciones"
      description="Producción y entregas del taller."
      actions={
        <Link
          href="/projects"
          className="text-accent hover:text-accent-strong inline-flex items-center gap-1 text-[13px] font-semibold"
        >
          Ver proyectos <ArrowRight size={14} aria-hidden />
        </Link>
      }
      data-testid="dashboard-operations"
    >
      {query.isPending && <Spinner label="Cargando indicadores operativos…" />}
      {query.isError && <Alert severity="error">{errorText(query.error)}</Alert>}
      {data && (
        <div className="space-y-6">
          {/* Atención: atrasos y próximas entregas primero. */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="border-border/70 bg-[#fdeceb]/50 rounded-lg border p-3.5">
              <div className="text-destructive flex items-center gap-2 text-[12px] font-semibold">
                <AlertTriangle size={15} aria-hidden /> Requiere atención
              </div>
              <div className="tnum mt-1.5 text-[24px] leading-tight font-semibold" data-testid="dash-overdue">
                {data.overdueCount}
              </div>
              <p className="text-muted-foreground text-xs">Proyectos atrasados con entrega vencida</p>
            </div>
            <div className="border-border/70 bg-[#fdf3e3]/50 rounded-lg border p-3.5">
              <div className="text-warning flex items-center gap-2 text-[12px] font-semibold">
                <CalendarClock size={15} aria-hidden /> Próximos 7 días
              </div>
              <div className="tnum mt-1.5 text-[24px] leading-tight font-semibold" data-testid="dash-upcoming">
                {data.upcomingCount}
              </div>
              <p className="text-muted-foreground text-xs">Entregas programadas esta semana</p>
            </div>
          </div>

          <div>
            <p className="text-muted-foreground mb-2.5 text-[12px] font-semibold">Proyectos por estado</p>
            <ul className="flex flex-wrap gap-2" data-testid="dash-status-counts">
              {Object.entries(data.countsByStatus).map(([status, count]) => (
                <li key={status}>
                  <Badge tone={STATUS_TONES[status] ?? "neutral"}>
                    {STATUS_LABELS[status] ?? status} · {count}
                  </Badge>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-muted-foreground text-xs">
            {active} proyecto{active === 1 ? "" : "s"} activo{active === 1 ? "" : "s"} ·{" "}
            <Link href="/projects" className="text-accent hover:text-accent-strong font-semibold">
              Abrir expedientes
            </Link>
          </p>
        </div>
      )}
    </Panel>
  );
}

function FinanceSection({ user, query }: { user: MeUser; query: ReturnType<typeof useDashboardFinance> }) {
  const data = query.data as DashboardFinance | undefined;
  return (
    <Panel title="Finanzas" description="Contratado, cobrado, saldo y costos del portafolio." data-testid="dashboard-finance">
      {query.isPending && <Spinner label="Cargando indicadores financieros…" />}
      {query.isError && <Alert severity="error">{errorText(query.error)}</Alert>}
      {data && (
        <div className="space-y-6">
          <KpiGrid>
            <Stat label="Total contratado" value={money(data.saleTotal)} hint={`${money(data.saleAmount)} + IVA ${money(data.saleTax)}`} emphasis testId="dash-sale-total" />
            <Stat label="Cobrado vigente" value={money(data.collected)} hint={`${data.projectCount} proyectos incluidos`} />
            <Stat label="Saldo pendiente" value={money(data.receivable)} emphasis testId="dash-receivable" />
            <Stat label="Costo directo" value={money(data.directCost)} hint="Gastos netos + IVA no recuperable + laboral" />
          </KpiGrid>
          <div className="grid gap-5 sm:grid-cols-2">
            {data.projectedCost === null ? (
              <p className="text-muted-foreground text-xs">
                Proyección no disponible: faltan estimaciones de costo restante en {data.missingEstimateCount}{" "}
                proyecto{data.missingEstimateCount === 1 ? "" : "s"} incluido{data.missingEstimateCount === 1 ? "" : "s"}.
              </p>
            ) : (
              <Stat
                label="Costo proyectado"
                value={money(String(data.projectedCost))}
                hint={`Margen proyectado: ${money(String(data.projectedMarginAmount))}`}
              />
            )}
            {data.missingEstimateCount > 0 && data.projectedCost !== null && (
              <p className="text-muted-foreground self-end text-xs">
                Sin estimación conocida: {data.missingEstimateCount} proyectos.
              </p>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

function WorkforceSection({ user, query }: { user: MeUser; query: ReturnType<typeof useDashboardWorkforce> }) {
  const data = query.data as DashboardWorkforce | undefined;
  const canSeeCost = roleHasPermission(user.role, "worker-rates:read");
  const maxWorkerMinutes = data ? Math.max(...data.byWorker.map((w) => Number(w.minutes)), 1) : 1;
  return (
    <Panel title="Personal" description="Horas registradas y distribución del trabajo." data-testid="dashboard-workforce">
      {query.isPending && <Spinner label="Cargando horas registradas…" />}
      {query.isError && <Alert severity="error">{errorText(query.error)}</Alert>}
      {data && (
        <div className="space-y-6">
          <KpiGrid>
            <Stat label="Horas del periodo" value={hours(data.hours)} hint={`${data.totalEntries} registros vigentes`} emphasis testId="dash-workforce-hours" />
            {canSeeCost && data.laborCost !== null && (
              <Stat label="Costo laboral" value={money(String(data.laborCost))} hint="Histórico vigente, según tarifas" />
            )}
          </KpiGrid>

          {data.byWorker.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-2.5 text-[12px] font-semibold">Distribución por trabajador</p>
              <ul className="space-y-2.5">
                {data.byWorker.map((w) => (
                  <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <span className="truncate text-sm font-medium">Trabajador {w.id.slice(0, 8)}…</span>
                    <span className="tnum text-muted-foreground text-xs">{w.hours} h</span>
                    <Meter value={(Number(w.minutes) / maxWorkerMinutes) * 100} className="col-span-2" label={w.hours} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.byProject.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-2 text-[12px] font-semibold">Distribución por proyecto</p>
              <ul className="flex flex-wrap gap-2">
                {data.byProject.map((p) => (
                  <li key={p.id}>
                    <Badge tone="neutral">{p.hours} h · {p.id.slice(0, 8)}…</Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-muted-foreground text-xs">
            Las horas se registran desde cada proyecto o trabajador; abra el expediente correspondiente para el
            detalle.
          </p>
        </div>
      )}
    </Panel>
  );
}

export function DashboardView({ user }: { user: MeUser }) {
  const operations = useDashboardOperations(user.id);
  const canSeeFinance = roleHasPermission(user.role, "payments:read");
  const finance = useDashboardFinance(user.id, canSeeFinance);
  const workforce = useDashboardWorkforce(user.id);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:items-start">
      <div className="space-y-4">
        <OperationsSection user={user} query={operations} />
        {canSeeFinance && <FinanceSection user={user} query={finance} />}
      </div>
      <WorkforceSection user={user} query={workforce} />
    </div>
  );
}
