import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, Role } from '@prisma/client';
import { AppException } from '../common/errors';
import { Permission, roleHasPermission } from '../common/roles';
import { PrismaService } from '../prisma/prisma.service';
import {
  DashboardFinanceDto,
  DashboardFinanceQueryDto,
  DashboardOperationsDto,
  DashboardProjectSeriesDto,
  DashboardProjectSeriesItemDto,
  DashboardProjectSeriesQueryDto,
  DashboardWorkforceDto,
  DashboardWorkforceGroupDto,
  DashboardWorkforceQueryDto,
} from './dto/dashboard.dto';

/**
 * Dashboard consolidado (ADR-03/06): agregaciones en PostgreSQL sobre la misma
 * foto de datos, sin N+1, sin duplicar importes por joins y sin persistir
 * totales derivados. Reutiliza las mismas reglas de vigencia (voided_at IS NULL)
 * y de costo que financialSummary de U07; no implementa una segunda formula.
 */
@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  private static readonly ALL_STATUSES: ProjectStatus[] = [
    ProjectStatus.DRAFT,
    ProjectStatus.ACTIVE,
    ProjectStatus.ON_HOLD,
    ProjectStatus.DELIVERED,
    ProjectStatus.CLOSED,
    ProjectStatus.CANCELLED,
  ];

  private static readonly DEFAULT_FINANCE_STATUSES: ProjectStatus[] = [
    ProjectStatus.ACTIVE,
    ProjectStatus.ON_HOLD,
    ProjectStatus.DELIVERED,
  ];

  /** Estados operativos con entrega vigente (ADR-06: atraso y proximas entregas). */
  private static readonly ACTIVE_LIKE: ProjectStatus[] = [ProjectStatus.ACTIVE, ProjectStatus.ON_HOLD];

  async operations(): Promise<DashboardOperationsDto> {
    // Fechas de negocio en America/Merida calculadas en PostgreSQL con la zona
    // operativa; dueDate es date y se compara contra hoy local (ADR-04/06).
    const rows = await this.prisma.$queryRaw<{ status: ProjectStatus; total: bigint }[]>`
      SELECT status, COUNT(*)::bigint AS total
      FROM projects
      GROUP BY status
    `;
    const overdue = await this.prisma.$queryRaw<{ total: bigint }[]>`
      SELECT COUNT(*)::bigint AS total
      FROM projects
      WHERE status IN ('ACTIVE', 'ON_HOLD')
        AND due_date IS NOT NULL
        AND due_date < (DATE((NOW() AT TIME ZONE 'America/Merida')))
    `;
    const upcoming = await this.prisma.$queryRaw<{ total: bigint }[]>`
      SELECT COUNT(*)::bigint AS total
      FROM projects
      WHERE status IN ('ACTIVE', 'ON_HOLD')
        AND due_date IS NOT NULL
        AND due_date BETWEEN DATE((NOW() AT TIME ZONE 'America/Merida'))
                         AND DATE((NOW() AT TIME ZONE 'America/Merida')) + INTERVAL '7 days'
    `;
    const counts = Object.fromEntries(
      DashboardService.ALL_STATUSES.map((status) => [status, 0]),
    ) as Record<ProjectStatus, number>;
    for (const row of rows) {
      counts[row.status] = Number(row.total);
    }
    return {
      countsByStatus: counts,
      overdueCount: Number(overdue[0]?.total ?? 0),
      upcomingCount: Number(upcoming[0]?.total ?? 0),
    };
  }

  async finance(query: DashboardFinanceQueryDto): Promise<DashboardFinanceDto> {
    const statuses =
      query.status !== undefined && query.status.length > 0
        ? query.status
        : DashboardService.DEFAULT_FINANCE_STATUSES;
    const customerFilter = query.customerId === undefined ? Prisma.empty : Prisma.sql`AND p.customer_id = ${query.customerId}::uuid`;
    // Subconsultas separadas por movimiento para no multiplicar importes por joins;
    // mismas reglas de vigencia y costo que financialSummary (U07).
    const rows = await this.prisma.$queryRaw<
      {
        project_count: bigint;
        sale_amount: Prisma.Decimal;
        sale_tax: Prisma.Decimal;
        collected: Prisma.Decimal;
        expense_cost: Prisma.Decimal;
        labor_cost: Prisma.Decimal;
        direct_plus_estimate: Prisma.Decimal | null;
        projects_without_estimate: bigint;
      }[]
    >`
      SELECT COUNT(*)::bigint AS project_count,
             COALESCE(SUM(p.sale_amount), 0) AS sale_amount,
             COALESCE(SUM(p.sale_tax), 0) AS sale_tax,
             COALESCE(SUM((SELECT SUM(amount) FROM payments WHERE project_id = p.id AND voided_at IS NULL)), 0) AS collected,
             COALESCE(SUM((SELECT SUM(net_amount + non_recoverable_tax) FROM expenses WHERE project_id = p.id AND voided_at IS NULL)), 0) AS expense_cost,
             COALESCE(SUM((SELECT SUM(labor_cost) FROM time_entries WHERE project_id = p.id AND voided_at IS NULL)), 0) AS labor_cost,
             SUM(CASE WHEN p.remaining_cost_estimate IS NOT NULL
                      THEN (SELECT COALESCE(SUM(net_amount + non_recoverable_tax), 0) FROM expenses WHERE project_id = p.id AND voided_at IS NULL)
                           + (SELECT COALESCE(SUM(labor_cost), 0) FROM time_entries WHERE project_id = p.id AND voided_at IS NULL)
                           + p.remaining_cost_estimate
                 END) AS direct_plus_estimate,
             COUNT(*) FILTER (WHERE p.remaining_cost_estimate IS NULL)::bigint AS projects_without_estimate
      FROM projects p
      WHERE p.status::text = ANY(${statuses}::text[])
        ${customerFilter}
    `;
    const row = rows[0];
    if (!row) {
      throw new AppException(HttpStatus.INTERNAL_SERVER_ERROR, 'DASHBOARD_QUERY_FAILED', 'La consulta de dashboard no devolvio resultados');
    }
    const saleAmount = row.sale_amount;
    const saleTax = row.sale_tax;
    const saleTotal = saleAmount.add(saleTax);
    const directCost = row.expense_cost.add(row.labor_cost);
    // Proyeccion agregada: null si falta la estimacion de cualquier proyecto
    // seleccionado; nunca se presenta una proyeccion parcial como completa (ADR-06).
    const projectedCost = row.projects_without_estimate > 0n ? null : row.direct_plus_estimate;
    const projectedMarginAmount = projectedCost === null ? null : saleAmount.minus(projectedCost);
    return {
      projectCount: Number(row.project_count),
      saleAmount: saleAmount.toFixed(2),
      saleTax: saleTax.toFixed(2),
      saleTotal: saleTotal.toFixed(2),
      collected: row.collected.toFixed(2),
      receivable: saleTotal.minus(row.collected).toFixed(2),
      directCost: directCost.toFixed(2),
      projectedCost: projectedCost?.toFixed(2) ?? null,
      projectedMarginAmount: projectedMarginAmount?.toFixed(2) ?? null,
      missingEstimateCount: Number(row.projects_without_estimate),
    };
  }

  async workforce(
    query: DashboardWorkforceQueryDto,
    role: Role,
  ): Promise<DashboardWorkforceDto> {
    const financial = roleHasPermission(role, Permission.WorkerRatesRead);
    const includeCost = financial && query.includeLaborCost !== false;
    const statuses = query.status ?? DashboardService.ALL_STATUSES;
    const customerFilter = query.customerId === undefined ? Prisma.empty : Prisma.sql`AND p.customer_id = ${query.customerId}::uuid`;
    const periodFilter =
      query.from === undefined && query.to === undefined
        ? Prisma.empty
        : Prisma.sql`AND te.worked_on >= ${query.from ?? '0001-01-01'}::date AND te.worked_on <= ${query.to ?? '9999-12-31'}::date`;
    const laborSelect = includeCost
      ? Prisma.sql`, COALESCE(SUM(te.labor_cost), 0) AS labor_cost`
      : Prisma.empty;
    const [totals, byWorker, byProject] = await Promise.all([
      this.prisma.$queryRaw<{ total_minutes: bigint; total_entries: bigint; total_labor_cost: Prisma.Decimal }[]>`
        SELECT COALESCE(SUM(te.minutes), 0)::bigint AS total_minutes,
               COUNT(*)::bigint AS total_entries,
               COALESCE(SUM(te.labor_cost), 0) AS total_labor_cost
        FROM time_entries te
        JOIN projects p ON p.id = te.project_id
        WHERE te.voided_at IS NULL
          AND p.status::text = ANY(${statuses}::text[])
          ${customerFilter}
          ${periodFilter}
      `,
      this.prisma.$queryRaw<{ id: string; name: string; minutes: bigint; labor_cost: Prisma.Decimal }[]>`
        SELECT te.worker_id AS id,
               w.name AS name,
               SUM(te.minutes)::bigint AS minutes
                ${laborSelect}
        FROM time_entries te
        JOIN projects p ON p.id = te.project_id
        JOIN workers w ON w.id = te.worker_id
        WHERE te.voided_at IS NULL
          AND p.status::text = ANY(${statuses}::text[])
          ${customerFilter}
          ${periodFilter}
        GROUP BY te.worker_id, w.name
        ORDER BY minutes DESC, te.worker_id
      `,
      this.prisma.$queryRaw<{ id: string; name: string; minutes: bigint; labor_cost: Prisma.Decimal }[]>`
        SELECT te.project_id AS id,
               p.name AS name,
               SUM(te.minutes)::bigint AS minutes
                ${laborSelect}
        FROM time_entries te
        JOIN projects p ON p.id = te.project_id
        WHERE te.voided_at IS NULL
          AND p.status::text = ANY(${statuses}::text[])
          ${customerFilter}
          ${periodFilter}
        GROUP BY te.project_id, p.name
        ORDER BY minutes DESC, te.project_id
      `,
    ]);
    const totalRow = totals[0];
    if (!totalRow) {
      throw new AppException(HttpStatus.INTERNAL_SERVER_ERROR, 'DASHBOARD_QUERY_FAILED', 'La consulta de dashboard no devolvio resultados');
    }
    const toGroup = (row: { id: string; name: string; minutes: bigint; labor_cost: Prisma.Decimal }): DashboardWorkforceGroupDto => ({
      id: row.id,
      name: row.name,
      minutes: String(row.minutes),
      hours: (Number(row.minutes) / 60).toFixed(2),
      laborCost: includeCost ? row.labor_cost.toFixed(2) : null,
    });
    return {
      minutes: String(totalRow.total_minutes),
      hours: (Number(totalRow.total_minutes) / 60).toFixed(2),
      totalEntries: Number(totalRow.total_entries),
      byWorker: byWorker.map(toGroup),
      byProject: byProject.map(toGroup),
      laborCost: includeCost ? totalRow.total_labor_cost.toFixed(2) : null,
    };
  }

  /**
   * Serie por proyecto para las graficas del dashboard (UX03). Extension aditiva:
   * mismas reglas de vigencia y costo que finance/financialSummary. Avance ponderado
   * excluyendo SKIPPED y partidas canceladas (ADR-07), calculado en SQL para evitar N+1.
   * Campos financieros solo para ADMIN/FINANCE.
   */
  async projectSeries(
    query: DashboardProjectSeriesQueryDto,
    role: Role,
  ): Promise<DashboardProjectSeriesDto> {
    const financial = roleHasPermission(role, Permission.DashboardFinanceRead);
    const statuses =
      query.status !== undefined && query.status.length > 0
        ? query.status
        : DashboardService.DEFAULT_FINANCE_STATUSES;
    const customerFilter = query.customerId === undefined ? Prisma.empty : Prisma.sql`AND p.customer_id = ${query.customerId}::uuid`;
    // Avance ponderado por proyecto con una sola consulta agregada: suma de pesos
    // aplicables y avance ponderado, excluyendo SKIPPED y partidas canceladas (ADR-07).
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        folio: string;
        name: string;
        status: ProjectStatus;
        progress_pct: Prisma.Decimal | null;
        collected: Prisma.Decimal;
        sale_amount: Prisma.Decimal;
        sale_tax: Prisma.Decimal;
        expense_cost: Prisma.Decimal;
        labor_cost: Prisma.Decimal;
        remaining_cost_estimate: Prisma.Decimal | null;
        worked_minutes: bigint;
      }[]
    >`
      SELECT p.id::text,
             p.folio::text AS folio,
             p.name,
             p.status,
             (SELECT CASE WHEN SUM(s.weight) FILTER (WHERE s.status <> 'SKIPPED') > 0
                   THEN ROUND(SUM(s.weight * s.progress) FILTER (WHERE s.status <> 'SKIPPED')::numeric
                              / SUM(s.weight) FILTER (WHERE s.status <> 'SKIPPED'), 2)
              END
       FROM project_items i
       JOIN project_stages s ON s.item_id = i.id
       WHERE i.project_id = p.id AND i.status <> 'CANCELLED') AS progress_pct,
             COALESCE((SELECT SUM(amount) FROM payments WHERE project_id = p.id AND voided_at IS NULL), 0) AS collected,
             p.sale_amount,
             p.sale_tax,
             COALESCE((SELECT SUM(net_amount + non_recoverable_tax) FROM expenses WHERE project_id = p.id AND voided_at IS NULL), 0) AS expense_cost,
             COALESCE((SELECT SUM(labor_cost) FROM time_entries WHERE project_id = p.id AND voided_at IS NULL), 0) AS labor_cost,
             p.remaining_cost_estimate,
              (SELECT COALESCE(SUM(te.minutes), 0) FROM time_entries te WHERE te.project_id = p.id AND te.voided_at IS NULL)::bigint AS worked_minutes
      FROM projects p
      WHERE p.status::text = ANY(${statuses}::text[])
        ${customerFilter}
      ORDER BY p.folio
    `;
    const items: DashboardProjectSeriesItemDto[] = rows.map((row) => {
      const directCost = row.expense_cost.add(row.labor_cost);
      // Saldo pendiente sobre total contratado (venta neta + IVA), igual que finance();
      // null solo si no hay contrato (venta neta 0 y sin cobros).
      const saleTotal = row.sale_amount.add(row.sale_tax);
      const receivable = row.sale_amount.isZero() && row.collected.isZero() ? null : saleTotal.minus(row.collected);
      // Utilidad proyectada: venta neta - (costo directo + estimacion restante);
      // null si falta la estimacion (nunca cero), misma regla que finance() (ADR-06).
      const projectedCost = row.remaining_cost_estimate === null ? null : directCost.add(row.remaining_cost_estimate);
      const projectedMargin = projectedCost === null ? null : row.sale_amount.minus(projectedCost);
      return {
        id: row.id,
        folio: row.folio,
        name: row.name,
        status: row.status,
        progressPct: row.progress_pct === null ? null : row.progress_pct.toFixed(2),
        collected: financial ? row.collected.toFixed(2) : null,
        receivable: financial && receivable !== null ? receivable.toFixed(2) : null,
        saleAmount: financial ? row.sale_amount.toFixed(2) : null,
        directCost: financial ? directCost.toFixed(2) : null,
        expenseCost: financial ? row.expense_cost.toFixed(2) : null,
        laborCost: financial ? row.labor_cost.toFixed(2) : null,
        hours: row.worked_minutes > 0n ? (Number(row.worked_minutes) / 60).toFixed(2) : null,
        // Utilidad proyectada (venta neta - costo directo - estimacion restante); null sin estimacion, solo ADMIN/FINANCE.
        projectedMarginAmount: financial ? projectedMargin?.toFixed(2) ?? null : null,
        projectedMarginPct:
          financial && projectedMargin !== null && !row.sale_amount.isZero()
            ? projectedMargin.dividedBy(row.sale_amount).times(100).toFixed(2)
            : null,
        estimateKnown: financial ? row.remaining_cost_estimate !== null : null,
      };
    });
    return { items };
  }
}
