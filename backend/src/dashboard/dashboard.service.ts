import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, Role } from '@prisma/client';
import { AppException } from '../common/errors';
import { Permission, roleHasPermission } from '../common/roles';
import { PrismaService } from '../prisma/prisma.service';
import {
  DashboardFinanceDto,
  DashboardFinanceQueryDto,
  DashboardOperationsDto,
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
      this.prisma.$queryRaw<{ id: string; minutes: bigint; labor_cost: Prisma.Decimal }[]>`
        SELECT te.worker_id AS id,
               SUM(te.minutes)::bigint AS minutes
               ${laborSelect}
        FROM time_entries te
        JOIN projects p ON p.id = te.project_id
        WHERE te.voided_at IS NULL
          AND p.status::text = ANY(${statuses}::text[])
          ${customerFilter}
          ${periodFilter}
        GROUP BY te.worker_id
        ORDER BY minutes DESC, te.worker_id
      `,
      this.prisma.$queryRaw<{ id: string; minutes: bigint; labor_cost: Prisma.Decimal }[]>`
        SELECT te.project_id AS id,
               SUM(te.minutes)::bigint AS minutes
               ${laborSelect}
        FROM time_entries te
        JOIN projects p ON p.id = te.project_id
        WHERE te.voided_at IS NULL
          AND p.status::text = ANY(${statuses}::text[])
          ${customerFilter}
          ${periodFilter}
        GROUP BY te.project_id
        ORDER BY minutes DESC, te.project_id
      `,
    ]);
    const totalRow = totals[0];
    if (!totalRow) {
      throw new AppException(HttpStatus.INTERNAL_SERVER_ERROR, 'DASHBOARD_QUERY_FAILED', 'La consulta de dashboard no devolvio resultados');
    }
    const toGroup = (row: { id: string; minutes: bigint; labor_cost: Prisma.Decimal }): DashboardWorkforceGroupDto => ({
      id: row.id,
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
}
