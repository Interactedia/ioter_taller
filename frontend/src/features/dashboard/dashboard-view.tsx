"use client";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CalendarClock } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Alert } from "@/components/ui/primitives";
import { Badge, Spinner } from "@/components/ui/table";
import { Meter, Panel, Stat } from "@/components/ui/ds";
import type { MeUser } from "@/lib/auth/navigation";
import { roleHasPermission } from "@/lib/auth/navigation";
import {
  useDashboardFinance,
  useDashboardOperations,
  useDashboardProjectSeries,
  useDashboardWorkforce,
  type DashboardFinance,
  type DashboardOperations,
  type DashboardProjectSeriesItem,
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

/* Paleta Signal & Steel: acero para series base, señal naranja para foco. */
const STEEL = "#5b6474";
const STEEL_DARK = "#0c1015";
const SIGNAL = "#ea580c";
const SUCCESS = "#0f7b3c";
const WARNING = "#8a5300";
const DESTRUCTIVE = "#b42318";
const INFO = "#1d4ed8";

const STATUS_COLORS: Record<string, string> = {
  DRAFT: STEEL,
  ACTIVE: INFO,
  ON_HOLD: WARNING,
  DELIVERED: SUCCESS,
  CLOSED: STEEL_DARK,
  CANCELLED: DESTRUCTIVE,
};

const CHART_AXIS = { fontSize: 11, fill: "var(--color-muted-foreground)" } as const;

function money(n: string): string {
  return `$${n}`;
}

function compactMoney(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}

function hoursText(minutes: string): string {
  return `${minutes} min`;
}

function moneyTooltip(prefix = "$"): (value: unknown) => string {
  return (value) => `${prefix}${Number(value).toLocaleString("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: string }).code ?? "";
    if (code === "UPSTREAM_UNAVAILABLE") return "El backend no está disponible.";
    if (code === "UPSTREAM_TIMEOUT") return "El backend no respondió a tiempo.";
  }
  return "No se pudieron cargar los indicadores.";
}

function EmptyChart({ message }: { message: string }) {
  return <p className="text-muted-foreground py-6 text-center text-xs">{message}</p>;
}

/** Grid de KPIs: ancho fluido, evita cuadrícula rígida de tarjetas iguales. */
function KpiGrid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 xl:grid-cols-4">{children}</dl>;
}

function OperationsSection({ query }: { query: ReturnType<typeof useDashboardOperations> }) {
  const data = query.data as DashboardOperations | undefined;
  const active: number = data ? (data.countsByStatus["ACTIVE"] ?? 0) : 0;
  const statusData = data
    ? Object.entries(data.countsByStatus)
        .map(([status, count]) => ({ status, label: STATUS_LABELS[status] ?? status, count }))
        .filter((d) => d.count > 0)
    : [];
  const totalProjects = statusData.reduce((acc, d) => acc + d.count, 0);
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
            <p className="text-muted-foreground mb-2.5 text-[12px] font-semibold">Distribución de proyectos por estado</p>
            {statusData.length === 0 ? (
              <EmptyChart message="Sin proyectos registrados todavía." />
            ) : (
              <div className="h-[220px] w-full" data-testid="dash-status-donut">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={statusData}
                      dataKey="count"
                      nameKey="label"
                      innerRadius="55%"
                      outerRadius="85%"
                      paddingAngle={2}
                      strokeWidth={0}
                    >
                      {statusData.map((d) => (
                        <Cell key={d.status} fill={STATUS_COLORS[d.status] ?? STEEL} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(value, name) => [`${value} proyecto${Number(value) === 1 ? "" : "s"}`, String(name)]}
                    />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
            <ul className="mt-2 flex flex-wrap gap-2" data-testid="dash-status-counts">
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
            {totalProjects} proyecto{totalProjects === 1 ? "" : "s"} en total · {active} activo{active === 1 ? "" : "s"} ·{" "}
            <Link href="/projects" className="text-accent hover:text-accent-strong font-semibold">
              Abrir expedientes
            </Link>
          </p>
        </div>
      )}
    </Panel>
  );
}

function FinanceSection({ query }: { query: ReturnType<typeof useDashboardFinance> }) {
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

/** Gráficas por proyecto, alimentadas por /dashboard/project-series. */
function ChartsSection({
  query,
  canSeeCost,
}: {
  query: ReturnType<typeof useDashboardProjectSeries>;
  canSeeCost: boolean;
}) {
  const data = query.data;
  const items: DashboardProjectSeriesItem[] = data?.items ?? [];
  const label = (p: DashboardProjectSeriesItem) => `#${p.folio} ${p.name}`;

  const progressData = items
    .filter((p) => p.progressPct !== null)
    .map((p) => ({ name: label(p), avance: Number(p.progressPct) }));
  const cobradoData = items
    .filter((p) => Number(p.saleAmount) > 0 || Number(p.collected) > 0)
    .map((p) => ({
      name: label(p),
      Cobrado: Number(p.collected),
      Pendiente: p.receivable === null ? 0 : Math.max(Number(p.receivable), 0),
    }));
  const costoData = items
    .filter((p) => canSeeCost && (Number(p.saleAmount) > 0 || Number(p.directCost) > 0))
    .map((p) => ({
      name: label(p),
      "Venta neta": Number(p.saleAmount),
      "Costo directo": Number(p.directCost),
    }));
  const costosDistribucion =
    canSeeCost && items.length > 0
      ? [
          { name: "Gastos", value: items.reduce((acc, p) => acc + Number(p.expenseCost ?? 0), 0) },
          { name: "Mano de obra", value: items.reduce((acc, p) => acc + Number(p.laborCost ?? 0), 0) },
        ].filter((d) => d.value > 0)
      : [];
  const horasData = items
    .filter((p) => p.hours !== null)
    .map((p) => ({ name: label(p), horas: Number(p.hours) }));
  const rentabilidadData = canSeeCost
    ? items
        .filter((p) => p.estimateKnown && p.projectedMarginAmount !== null && Number(p.saleAmount) > 0)
        .map((p) => ({ name: label(p), utilidad: Number(p.projectedMarginAmount) }))
    : [];
  return (
    <Panel
      title="Gráficas por proyecto"
      description="Avance, cobranza, costos y horas del portafolio operativo."
      data-testid="dashboard-charts"
    >
      {query.isPending && <Spinner label="Cargando series por proyecto…" />}
      {query.isError && <Alert severity="error">{errorText(query.error)}</Alert>}
      {data && items.length === 0 && (
        <EmptyChart message="Sin proyectos operativos (activo, en pausa o entregado) para graficar." />
      )}
      {data && items.length > 0 && (
        <div className="grid gap-8 xl:grid-cols-2">
          {/* Avance de producción */}
          <div>
            <p className="text-muted-foreground mb-1 text-[12px] font-semibold">Avance de producción (%)</p>
            {progressData.length === 0 ? (
              <EmptyChart message="Sin partidas con etapas: avance no calculable." />
            ) : (
              <div className="h-[240px] w-full" data-testid="dash-chart-progress">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={progressData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={CHART_AXIS} unit="%" />
                    <YAxis type="category" dataKey="name" width={140} tick={{ ...CHART_AXIS }} tickLine={false} />
                    <Tooltip formatter={(v) => [`${v}%`, "Avance"]} />
                    <Bar dataKey="avance" fill={SIGNAL} radius={[0, 3, 3, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Cobrado vs pendiente (sobre total contratado con IVA) */}
          <div>
            <p className="text-muted-foreground mb-1 text-[12px] font-semibold">Cobrado frente a pendiente (MXN)</p>
            {cobradoData.length === 0 ? (
              <EmptyChart message="Sin contratación ni cobros registrados." />
            ) : (
              <div className="h-[240px] w-full" data-testid="dash-chart-collected">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cobradoData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                    <XAxis type="number" tick={CHART_AXIS} tickFormatter={compactMoney} />
                    <YAxis type="category" dataKey="name" width={140} tick={CHART_AXIS} tickLine={false} />
                    <Tooltip formatter={moneyTooltip()} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Cobrado" stackId="c" fill={SUCCESS} maxBarSize={18} />
                    <Bar dataKey="Pendiente" stackId="c" fill={WARNING} radius={[0, 3, 3, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Venta neta vs costo directo — solo ADMIN/FINANCE */}
          {canSeeCost && (
            <div>
              <p className="text-muted-foreground mb-1 text-[12px] font-semibold">Venta neta frente a costo directo (MXN)</p>
              {costoData.length === 0 ? (
                <EmptyChart message="Sin ventas ni costos registrados." />
              ) : (
                <div className="h-[240px] w-full" data-testid="dash-chart-sale-cost">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costoData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                      <XAxis type="number" tick={CHART_AXIS} tickFormatter={compactMoney} />
                      <YAxis type="category" dataKey="name" width={140} tick={CHART_AXIS} tickLine={false} />
                      <Tooltip formatter={moneyTooltip()} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="Venta neta" fill={STEEL_DARK} maxBarSize={10} radius={[0, 3, 3, 0]} />
                      <Bar dataKey="Costo directo" fill={SIGNAL} maxBarSize={10} radius={[0, 3, 3, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* Distribución de costos: gastos vs mano de obra — solo ADMIN/FINANCE */}
          {canSeeCost && (
            <div>
              <p className="text-muted-foreground mb-1 text-[12px] font-semibold">Distribución de costos (MXN)</p>
              {costosDistribucion.length === 0 ? (
                <EmptyChart message="Sin gastos ni mano de obra registrados." />
              ) : (
                <div className="h-[240px] w-full" data-testid="dash-chart-cost-mix">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={costosDistribucion} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} strokeWidth={0}>
                        <Cell fill={STEEL} />
                        <Cell fill={SIGNAL} />
                      </Pie>
                      <Tooltip formatter={moneyTooltip()} />
                      <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          )}

          {/* Rentabilidad proyectada (con estimación conocida) — solo ADMIN/FINANCE */}
          {canSeeCost && (
            <div>
              <p className="text-muted-foreground mb-1 text-[12px] font-semibold">
                Utilidad proyectada (venta neta − costo directo − estimación restante, MXN)
              </p>
              {rentabilidadData.length === 0 ? (
                <EmptyChart message="Sin proyectos con estimación de costo restante conocida; no se proyecta utilidad." />
              ) : (
                <>
                  <div className="h-[240px] w-full" data-testid="dash-chart-margin">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={rentabilidadData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                        <XAxis type="number" tick={CHART_AXIS} tickFormatter={compactMoney} />
                        <YAxis type="category" dataKey="name" width={140} tick={CHART_AXIS} tickLine={false} />
                        <Tooltip formatter={moneyTooltip()} />
                        <Bar dataKey="utilidad" name="Utilidad proyectada" fill={STEEL_DARK} radius={[0, 3, 3, 0]} maxBarSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <p className="text-muted-foreground mt-1 text-[11px]">
                    * Proyectada con la estimación de costo restante; la utilidad final solo se determina al cierre del proyecto.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Horas por proyecto */}
          <div>
            <p className="text-muted-foreground mb-1 text-[12px] font-semibold">Horas trabajadas por proyecto</p>
            {horasData.length === 0 ? (
              <EmptyChart message="Sin horas registradas en proyectos operativos." />
            ) : (
              <div className="h-[240px] w-full" data-testid="dash-chart-hours">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={horasData} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" horizontal={false} />
                    <XAxis type="number" tick={CHART_AXIS} unit=" h" />
                    <YAxis type="category" dataKey="name" width={140} tick={CHART_AXIS} tickLine={false} />
                    <Tooltip formatter={(v) => [`${v} h`, "Horas"]} />
                    <Bar dataKey="horas" fill={INFO} radius={[0, 3, 3, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}
    </Panel>
  );
}

function WorkforceSection({ query, canSeeCost }: { query: ReturnType<typeof useDashboardWorkforce>; canSeeCost: boolean }) {
  const data = query.data as DashboardWorkforce | undefined;
  const maxWorkerMinutes = data ? Math.max(...data.byWorker.map((w) => Number(w.minutes)), 1) : 1;
  return (
    <Panel title="Personal" description="Horas registradas y distribución del trabajo." data-testid="dashboard-workforce">
      {query.isPending && <Spinner label="Cargando horas registradas…" />}
      {query.isError && <Alert severity="error">{errorText(query.error)}</Alert>}
      {data && (
        <div className="space-y-6">
          <KpiGrid>
            <Stat label="Horas del periodo" value={hoursText(data.hours)} hint={`${data.totalEntries} registros vigentes`} emphasis testId="dash-workforce-hours" />
            {canSeeCost && data.laborCost !== null && (
              <Stat label="Costo laboral" value={money(String(data.laborCost))} hint="Histórico vigente, según tarifas" />
            )}
          </KpiGrid>

          {data.byWorker.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-2.5 text-[12px] font-semibold">Horas por trabajador</p>
              <ul className="space-y-2.5">
                {data.byWorker.map((w) => (
                  <li key={w.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1">
                    <span className="truncate text-sm font-medium">{w.name}</span>
                    <span className="tnum text-muted-foreground text-xs">{w.hours} h</span>
                    <Meter value={(Number(w.minutes) / maxWorkerMinutes) * 100} className="col-span-2" label={w.hours} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {data.byProject.length > 0 && (
            <div>
              <p className="text-muted-foreground mb-2 text-[12px] font-semibold">Horas por proyecto</p>
              <ul className="flex flex-wrap gap-2">
                {data.byProject.map((p) => (
                  <li key={p.id}>
                    <Badge tone="neutral">{p.hours} h · {p.name}</Badge>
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
  const canSeeCost = roleHasPermission(user.role, "worker-rates:read");
  const finance = useDashboardFinance(user.id, canSeeFinance);
  const workforce = useDashboardWorkforce(user.id);
  const projectSeries = useDashboardProjectSeries(user.id);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] xl:items-start">
        <OperationsSection query={operations} />
        <WorkforceSection query={workforce} canSeeCost={canSeeCost} />
      </div>
      <ChartsSection query={projectSeries} canSeeCost={canSeeCost} />
      {canSeeFinance && <FinanceSection query={finance} />}
    </div>
  );
}
