import { saleComponents } from '../vat/allocation';
import { Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, Role } from '@prisma/client';
import { financialStatusOf, FinancialStatus } from '../common/financial';
import { PaymentsService } from '../payments/payments.service';
import { ProductionService } from '../production/production.service';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import {
  CreateProjectDto,
  FinancialChangeDto,
  ProjectFinancialDto,
  ProjectFinancialSummaryDto,
  ProjectOperationalDto,
  StatusEventDto,
  TransitionProjectDto,
  UpdateProjectFinancialDto,
  UpdateProjectOperationalDto,
} from './dto/project.dto';
import { ProjectQueryDto } from './dto/project-query.dto';

type ProjectFull = Prisma.ProjectGetPayload<{}>;

const OPERATIONAL_SELECT = {
  id: true,
  folio: true,
  customerId: true,
  name: true,
  description: true,
  status: true,
  startDate: true,
  dueDate: true,
  deliveredAt: true,
  closedAt: true,
  responsibleUserId: true,
} satisfies Prisma.ProjectSelect;

const FINANCIAL_SELECT = {
  ...OPERATIONAL_SELECT,
  saleAmount: true,
  saleTax: true,
  budgetAmount: true,
  remainingCostEstimate: true,
} satisfies Prisma.ProjectSelect;

/** Transiciones habilitadas por ADR-07; canName -> quien las ejecuta. */
const TRANSITIONS: Partial<Record<ProjectStatus, Partial<Record<ProjectStatus, 'ADMIN_SUPERVISOR' | 'ADMIN'>>>> = {
  DRAFT: { ACTIVE: 'ADMIN_SUPERVISOR', CANCELLED: 'ADMIN' },
  ACTIVE: { ON_HOLD: 'ADMIN_SUPERVISOR', DELIVERED: 'ADMIN_SUPERVISOR', CANCELLED: 'ADMIN' },
  ON_HOLD: { ACTIVE: 'ADMIN_SUPERVISOR', CANCELLED: 'ADMIN' },
  DELIVERED: { CLOSED: 'ADMIN', ACTIVE: 'ADMIN' },
  CLOSED: { DELIVERED: 'ADMIN' },
};

/** Motivo obligatorio al cancelar, pausar y reabrir (ADR-07). */
const REASON_REQUIRED: Partial<Record<ProjectStatus, true>> = {
  CANCELLED: true,
  ON_HOLD: true,
};

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly production: ProductionService,
    private readonly payments: PaymentsService,
  ) {}

  /** Proyeccion segun rol: SUPERVISOR/VIEWER nunca reciben importes (ADR-03/05). */
  projectionFor(role: Role): Prisma.ProjectSelect {
    return role === Role.ADMIN || role === Role.FINANCE ? FINANCIAL_SELECT : OPERATIONAL_SELECT;
  }

  /** Serializa Decimal a string y folio bigint a string (ADR-05). */
  toOperational(project: ProjectFull, progress = 0): ProjectOperationalDto {
    return {
      id: project.id,
      folio: project.folio.toString(),
      customerId: project.customerId,
      name: project.name,
      description: project.description,
      status: project.status,
      progress: Math.round(progress * 100) / 100,
      startDate: project.startDate,
      dueDate: project.dueDate,
      deliveredAt: project.deliveredAt,
      closedAt: project.closedAt,
      responsibleUserId: project.responsibleUserId,
    };
  }

  toFinancial(
    project: ProjectFull,
    progress = 0,
    collected: Prisma.Decimal = new Prisma.Decimal(0),
    directCost: Prisma.Decimal = new Prisma.Decimal(0),
  ): ProjectFinancialDto {
    const saleTotal = project.saleAmount.add(project.saleTax);
    const receivable = saleTotal.minus(collected);
    const currentDirectMargin = project.saleAmount.minus(directCost);
    const currentDirectMarginPct = project.saleAmount.isZero()
      ? null
      : currentDirectMargin
          .dividedBy(project.saleAmount)
          .times(100)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          .toFixed(2);
    return {
      ...this.toOperational(project, progress),
      saleAmount: project.saleAmount.toFixed(2),
      saleTax: project.saleTax.toFixed(2),
      saleTotal: saleTotal.toFixed(2),
      collected: collected.toFixed(2),
      receivable: receivable.toFixed(2),
      financialStatus: financialStatusOf(saleTotal, collected),
      budgetAmount: project.budgetAmount?.toFixed(2) ?? null,
      remainingCostEstimate: project.remainingCostEstimate?.toFixed(2) ?? null,
      directCost: directCost.toFixed(2),
      currentDirectMarginAmount: currentDirectMargin.toFixed(2),
      currentDirectMarginPct,
    };
  }

  /**
   * Costo directo actual de varios proyectos en una consulta agrupada (sin N+1).
   * Mismas reglas que financialSummary (ADR-05/07): gastos vigentes (neto + IVA
   * no recuperable; el recuperable no entra al costo) mas costo laboral historico
   * vigente; excluye movimientos anulados.
   */
  async directCostByProjectIds(projectIds: string[]): Promise<Map<string, Prisma.Decimal>> {
    const result = new Map<string, Prisma.Decimal>();
    if (projectIds.length === 0) {
      return result;
    }
    const rows = await this.prisma.$queryRaw<{ project_id: string; expense_cost: Prisma.Decimal; labor_cost: Prisma.Decimal }[]>`
      SELECT x.project_id,
             COALESCE(SUM(x.expense_cost), 0) AS expense_cost,
             COALESCE(SUM(x.labor_cost), 0) AS labor_cost
      FROM (
        SELECT e.project_id, e.net_amount + e.non_recoverable_tax AS expense_cost, 0::numeric AS labor_cost
        FROM expenses e
        WHERE e.project_id = ANY(${projectIds}::uuid[]) AND e.voided_at IS NULL
        UNION ALL
        SELECT t.project_id, 0::numeric AS expense_cost, t.labor_cost AS labor_cost
        FROM time_entries t
        WHERE t.project_id = ANY(${projectIds}::uuid[]) AND t.voided_at IS NULL
      ) x
      GROUP BY x.project_id
    `;
    for (const row of rows) {
      result.set(row.project_id, row.expense_cost.add(row.labor_cost));
    }
    return result;
  }

  /**
   * Resumen financiero consolidado del proyecto (ADR-05/07): una sola consulta
   * agrega cobranza, gastos y mano de obra sobre la misma foto de PostgreSQL,
   * sin multiplicar importes por joins ni persistir totales derivados.
   *
   * - expenseCost = neto + impuesto no recuperable de gastos vigentes (el IVA
   *   recuperable nunca entra al costo directo).
   * - laborCost = costos historicos vigentes; no se recalcula con tarifas actuales.
   * - Estimacion de costo restante desconocida (null): los indicadores derivados
   *   quedan null, nunca cero implicito.
   * - budgetVariance = presupuesto - costo proyectado; positiva es favorable.
   */
  async financialSummary(id: string): Promise<ProjectFinancialSummaryDto> {
    const rows = await this.prisma.$queryRaw<
      {
        id: string;
        status: ProjectStatus;
        sale_amount: Prisma.Decimal;
        sale_tax: Prisma.Decimal;
        budget_amount: Prisma.Decimal | null;
        remaining_cost_estimate: Prisma.Decimal | null;
        collected: Prisma.Decimal;
        expense_cost: Prisma.Decimal;
        labor_cost: Prisma.Decimal;
      }[]
    >`
      SELECT p.id,
             p.status,
             p.sale_amount,
             p.sale_tax,
             p.budget_amount,
             p.remaining_cost_estimate,
             COALESCE((SELECT SUM(amount) FROM payments WHERE project_id = p.id AND voided_at IS NULL), 0) AS collected,
             COALESCE((SELECT SUM(net_amount + non_recoverable_tax) FROM expenses WHERE project_id = p.id AND voided_at IS NULL), 0) AS expense_cost,
             COALESCE((SELECT SUM(labor_cost) FROM time_entries WHERE project_id = p.id AND voided_at IS NULL), 0) AS labor_cost
      FROM projects p
      WHERE p.id = ${id}::uuid
    `;
    const row = rows[0];
    if (!row) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }

    const saleTotal = row.sale_amount.add(row.sale_tax);
    const receivable = saleTotal.minus(row.collected);
    const directCost = row.expense_cost.add(row.labor_cost);
    const currentDirectMargin = row.sale_amount.minus(directCost);
    const projectedCost =
      row.remaining_cost_estimate === null ? null : directCost.add(row.remaining_cost_estimate);
    const projectedMarginAmount = projectedCost === null ? null : row.sale_amount.minus(projectedCost);
    const projectedMarginPct =
      projectedMarginAmount === null || row.sale_amount.isZero()
        ? null
        : projectedMarginAmount
            .dividedBy(row.sale_amount)
            .times(100)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const budgetVariance =
      projectedCost === null || row.budget_amount === null ? null : row.budget_amount.minus(projectedCost);

    return {
      projectId: row.id,
      saleAmount: row.sale_amount.toFixed(2),
      saleTax: row.sale_tax.toFixed(2),
      saleTotal: saleTotal.toFixed(2),
      collected: row.collected.toFixed(2),
      receivable: receivable.toFixed(2),
      expenseCost: row.expense_cost.toFixed(2),
      laborCost: row.labor_cost.toFixed(2),
      directCost: directCost.toFixed(2),
      budgetAmount: row.budget_amount?.toFixed(2) ?? null,
      remainingCostEstimate: row.remaining_cost_estimate?.toFixed(2) ?? null,
      projectedCost: projectedCost?.toFixed(2) ?? null,
      projectedMarginAmount: projectedMarginAmount?.toFixed(2) ?? null,
      projectedMarginPct: projectedMarginPct?.toFixed(2) ?? null,
      budgetVariance: budgetVariance?.toFixed(2) ?? null,
      financialStatus: financialStatusOf(saleTotal, row.collected),
      currentDirectMarginAmount: currentDirectMargin.toFixed(2),
      finalMarginAmount: row.status === ProjectStatus.CLOSED ? currentDirectMargin.toFixed(2) : null,
    };
  }

  async list(
    query: ProjectQueryDto,
    page: number,
    limit: number,
    role: Role,
  ): Promise<ListResponseDto<ProjectOperationalDto | ProjectFinancialDto>> {
    const where: Prisma.ProjectWhereInput = {
      customer: query.customerActive === undefined ? undefined : { archivedAt: query.customerActive ? null : { not: null } },
    };
    if (query.q) {
      const asNumber = Number(query.q);
      where.OR = [
        { name: { contains: query.q, mode: 'insensitive' } },
        ...(Number.isInteger(asNumber) && asNumber > 0 ? [{ folio: BigInt(asNumber) }] : []),
      ];
    }
    if (query.customerId !== undefined) {
      where.customerId = query.customerId;
    }
    if (query.status !== undefined && query.status.length > 0) {
      where.status = { in: query.status };
    }
    if (query.responsibleUserId !== undefined) {
      where.responsibleUserId = query.responsibleUserId;
    }
    if (query.dueFrom !== undefined || query.dueTo !== undefined) {
      where.dueDate = {
        ...(query.dueFrom !== undefined ? { gte: query.dueFrom } : {}),
        ...(query.dueTo !== undefined ? { lte: query.dueTo } : {}),
      };
    }

    const [total, items, pageIds] = await Promise.all([
      this.prisma.project.count({ where }),
      this.prisma.project.findMany({
        where,
        select: this.projectionFor(role),
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      // IDs de la pagina para calcular avance sin N+1 dentro de toOperational.
      this.prisma.project.findMany({
        where,
        select: { id: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const progressById = new Map<string, number>();
    for (const projectId of pageIds.map((p) => p.id)) {
      progressById.set(projectId, await this.production.projectProgressOf(projectId));
    }
    // Cobrado vigente por proyecto de la pagina en una sola consulta (sin N+1).
    const collectedById =
      role === Role.ADMIN || role === Role.FINANCE
        ? await this.payments.collectedByProjectIds(pageIds.map((p) => p.id))
        : new Map<string, Prisma.Decimal>();

    // Costo directo actual por proyecto de la pagina en una consulta agrupada (sin N+1).
    const directCostById =
      role === Role.ADMIN || role === Role.FINANCE
        ? await this.directCostByProjectIds(pageIds.map((p) => p.id))
        : new Map<string, Prisma.Decimal>();
    return {
      items: items.map((item) =>
        role === Role.ADMIN || role === Role.FINANCE
          ? this.toFinancial(
              item as ProjectFull,
              progressById.get(item.id) ?? 0,
              collectedById.get(item.id) ?? new Prisma.Decimal(0),
              directCostById.get(item.id) ?? new Prisma.Decimal(0),
            )
          : this.toOperational(item as ProjectFull, progressById.get(item.id) ?? 0),
      ),
      page,
      limit,
      total,
    };
  }

  async get(id: string, role: Role): Promise<ProjectOperationalDto | ProjectFinancialDto> {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
    const progress = await this.production.projectProgressOf(id);
    if (role !== Role.ADMIN && role !== Role.FINANCE) {
      return this.toOperational(project, progress);
    }
    const collected = await this.payments.collectedFor(id);
    return this.toFinancial(project, progress, collected);
  }

  async create(dto: CreateProjectDto, actorId: string, transaction?: Prisma.TransactionClient): Promise<ProjectFinancialDto> {
    const financial = {
      saleAmount: dto.saleAmount,
      saleTax: dto.saleTax,
      budgetAmount: dto.budgetAmount,
      remainingCostEstimate: dto.remainingCostEstimate,
    };

    const create = async (tx: Prisma.TransactionClient) => {
      const customer = await tx.customer.findUnique({
        where: { id: dto.customerId },
        select: { id: true, archivedAt: true },
      });
      if (!customer) {
        throw AppException.notFound('CUSTOMER_NOT_FOUND', 'Cliente no encontrado');
      }
      if (customer.archivedAt) {
        throw AppException.conflict('CUSTOMER_ARCHIVED', 'No se pueden crear proyectos para clientes archivados');
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      if (dto.dueDate !== undefined && dto.startDate !== undefined && dto.dueDate < dto.startDate) {
        throw AppException.badRequest('INVALID_DATE_RANGE', 'La fecha de entrega no puede ser anterior al inicio');
      }

      const project = await tx.project.create({
        data: {
          customerId: dto.customerId,
          name: dto.name,
          description: dto.description,
          saleAmount: financial.saleAmount,
          saleTax: financial.saleTax,
          budgetAmount: financial.budgetAmount,
          remainingCostEstimate: financial.remainingCostEstimate,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          responsibleUserId: dto.responsibleUserId,
        },
      });

      // Evento por cambio de estado, incluida la creacion (ADR-07).
      await tx.projectStatusEvent.create({
        data: { projectId: project.id, toStatus: ProjectStatus.DRAFT, actorId },
      });

      return this.toFinancial(project, 0);
    };
    return transaction ? create(transaction) : this.prisma.$transaction(create);
  }

  /** Solo campos operativos; nunca financieros ni estado (ADR-05/06). */
  async updateOperational(id: string, dto: UpdateProjectOperationalDto): Promise<ProjectOperationalDto> {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({ where: { id } });
      if (!project) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (['DELIVERED', 'CLOSED', 'CANCELLED'].includes(project.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede editar un proyecto entregado, cerrado o cancelado');
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      const startDate = dto.startDate !== undefined ? new Date(dto.startDate) : project.startDate;
      const dueDate = dto.dueDate !== undefined ? new Date(dto.dueDate) : project.dueDate;
      if (dueDate && startDate && dueDate < startDate) {
        throw AppException.badRequest('INVALID_DATE_RANGE', 'La fecha de entrega no puede ser anterior al inicio');
      }

      return tx.project.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.description === undefined ? {} : { description: dto.description }),
          ...(dto.startDate === undefined ? {} : { startDate: new Date(dto.startDate) }),
          ...(dto.dueDate === undefined ? {} : { dueDate: new Date(dto.dueDate) }),
          ...(dto.responsibleUserId === undefined ? {} : { responsibleUserId: dto.responsibleUserId }),
        },
      }).then((updated) =>
        this.production.projectProgressOf(id).then((progress) => this.toOperational(updated, progress)),
      );
    });
  }

  /** Precio, impuesto, presupuesto y estimacion; audita antes/despues en la misma transaccion (ADR-06). */
  async updateFinancial(id: string, dto: UpdateProjectFinancialDto, actorId: string): Promise<ProjectFinancialDto> {
    return this.prisma.$transaction(async (tx) => {
      // Bloquear la fila del proyecto para coordinar con cobros y anulaciones (ADR-04/06).
      const locked = await tx.$queryRaw<{
        status: ProjectStatus;
        saleAmount: Prisma.Decimal;
        saleTax: Prisma.Decimal;
        budgetAmount: Prisma.Decimal | null;
        remainingCostEstimate: Prisma.Decimal | null;
      }[]>`
        SELECT status, sale_amount AS "saleAmount", sale_tax AS "saleTax",
               budget_amount AS "budgetAmount", remaining_cost_estimate AS "remainingCostEstimate"
        FROM projects WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      const current = locked[0];
      // ADR-07 congela la produccion en DELIVERED/CLOSED/CANCELLED. En CLOSED y
      // CANCELLED no se admiten cambios financieros; en DELIVERED solo la
      // estimacion de costo restante (D-U07-01); en DRAFT/ACTIVE/ON_HOLD el
      // cambio financiero completo, con auditoria antes/despues.
      if (['CLOSED', 'CANCELLED'].includes(current.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede editar un proyecto cerrado o cancelado');
      }
      // D-U07-01: en DELIVERED solo es actualizable la estimacion de costo
      // restante. Precio, impuesto y presupuesto quedan bloqueados y la
      // solicitud se rechaza completa, sin actualizaciones parciales.
      if (current.status === ProjectStatus.DELIVERED) {
        const prohibited = (['saleAmount', 'saleTax', 'budgetAmount'] as const).filter(
          (field) => dto[field] !== undefined,
        );
        if (prohibited.length > 0) {
          throw AppException.conflict(
            'PROJECT_FINANCIAL_LOCKED',
            'En un proyecto entregado solo se puede actualizar la estimacion de costo restante',
            { prohibitedFields: prohibited },
          );
        }
      }

      const before: Record<string, string | null> = {};
      const after: Record<string, string | null> = {};
      // Comparar como Decimal para evitar falsos positivos por formato string.
      const next = {
        saleAmount: new Prisma.Decimal(dto.saleAmount ?? current.saleAmount),
        saleTax: new Prisma.Decimal(dto.saleTax ?? current.saleTax),
        budgetAmount: dto.budgetAmount === undefined ? current.budgetAmount : new Prisma.Decimal(dto.budgetAmount),
        remainingCostEstimate:
          dto.remainingCostEstimate === undefined
            ? current.remainingCostEstimate
            : new Prisma.Decimal(dto.remainingCostEstimate),
      };
      const changed = (a: Prisma.Decimal | null, b: Prisma.Decimal | null): boolean =>
        (a === null) !== (b === null) || (a !== null && b !== null && !a.equals(b));
      if (changed(current.saleAmount, next.saleAmount)) {
        before.saleAmount = current.saleAmount.toFixed(2);
        after.saleAmount = next.saleAmount.toFixed(2);
      }
      if (changed(current.saleTax, next.saleTax)) {
        before.saleTax = current.saleTax.toFixed(2);
        after.saleTax = next.saleTax.toFixed(2);
      }
      if (changed(current.budgetAmount, next.budgetAmount)) {
        before.budgetAmount = current.budgetAmount?.toFixed(2) ?? null;
        after.budgetAmount = next.budgetAmount?.toFixed(2) ?? null;
      }
      if (changed(current.remainingCostEstimate, next.remainingCostEstimate)) {
        before.remainingCostEstimate = current.remainingCostEstimate?.toFixed(2) ?? null;
        after.remainingCostEstimate = next.remainingCostEstimate?.toFixed(2) ?? null;
      }

      // El total contratado vigente no puede quedar por debajo de lo cobrado (ADR-06:78).
      const collected = await this.payments.collectedFor(id, tx);
      const newTotal = next.saleAmount.add(next.saleTax);
      if (collected.comparedTo(newTotal) > 0) {
        throw AppException.conflict(
          'SALE_BELOW_COLLECTED',
          'El total contratado no puede quedar por debajo del total cobrado vigente',
          { collected: collected.toFixed(2), saleTotal: newTotal.toFixed(2) },
        );
      }

      if (before.saleAmount !== undefined || before.saleTax !== undefined) {
        const assigned = await saleComponents(tx, id);
        if (!assigned.unknown.isZero() || next.saleTax.lt(assigned.vat) || next.saleAmount.lt(assigned.net))
          throw AppException.conflict('VAT_COMPONENT_INVALID', 'Concilia el IVA histórico o conserva los componentes ya cobrados.');
      }
      const updated = await tx.project.update({
        where: { id },
        data: {
          saleAmount: next.saleAmount,
          saleTax: next.saleTax,
          budgetAmount: next.budgetAmount,
          remainingCostEstimate: next.remainingCostEstimate,
        },
      });

      if (Object.keys(before).length > 0) {
        await tx.projectFinancialChange.create({
          data: { projectId: id, actorId, beforeJson: before, afterJson: after },
        });
      }

      const progress = await this.production.projectProgressOf(id);
      return this.toFinancial(updated, progress, collected);
    });
  }

  /** Matriz ADR-07; validaciones de ACTIVE/cierre (cobranza, partidas) llegan con U03/U04/U07. */
  async transition(id: string, dto: TransitionProjectDto, actorId: string, role: Role): Promise<ProjectOperationalDto> {
    const reasonRequired = REASON_REQUIRED[dto.status];
    if (reasonRequired && !dto.reason?.trim()) {
      throw AppException.badRequest('REASON_REQUIRED', 'El motivo es obligatorio para esta transicion');
    }

    return this.prisma.$transaction(async (tx) => {
      // Bloquear la fila del proyecto antes de mutar estado (ADR-04).
      const locked = await tx.$queryRaw<{
        status: ProjectStatus;
        saleAmount: Prisma.Decimal;
        saleTax: Prisma.Decimal;
        remainingCostEstimate: Prisma.Decimal | null;
      }[]>`
        SELECT status,
               sale_amount AS "saleAmount",
               sale_tax AS "saleTax",
               remaining_cost_estimate AS "remainingCostEstimate"
        FROM projects WHERE id = ${id}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      const current = locked[0];
      const from = current.status;
      if (from === dto.status) {
        throw AppException.conflict('INVALID_TRANSITION', 'El proyecto ya se encuentra en ese estado');
      }
      const rule = TRANSITIONS[from]?.[dto.status];
      if (!rule) {
        throw AppException.conflict(
          'INVALID_TRANSITION',
          `Transicion ${from} -> ${dto.status} no permitida`,
        );
      }
      if (rule === 'ADMIN' && role !== Role.ADMIN) {
        throw AppException.forbidden('FORBIDDEN', 'Esta transicion requiere ADMIN');
      }
      // Reapertura: motivo obligatorio (ADR-07/INT-07-08).
      if (from === ProjectStatus.CLOSED && !dto.reason?.trim()) {
        throw AppException.badRequest('REASON_REQUIRED', 'El motivo es obligatorio para reabrir el proyecto');
      }
      // D-U07-02: volver a produccion desde DELIVERED exige ADMIN (matriz) y
      // motivo obligatorio; el motivo queda en el evento de transicion.
      if (from === ProjectStatus.DELIVERED && dto.status === ProjectStatus.ACTIVE && !dto.reason?.trim()) {
        throw AppException.badRequest(
          'REASON_REQUIRED',
          'El motivo es obligatorio para reabrir la produccion de un proyecto entregado',
        );
      }

      // Validaciones de produccion U03: ACTIVE exige partida activa con etapas;
      // DELIVERED exige partidas no canceladas completas (ADR-07). La exigencia
      // de partida activa rige la activacion inicial y la reanudacion; la
      // reapertura a produccion desde DELIVERED solo exige ADMIN y motivo
      // (D-U07-02) y reutiliza la estructura de produccion ya existente.
      if (
        dto.status === ProjectStatus.DELIVERED ||
        (dto.status === ProjectStatus.ACTIVE && from !== ProjectStatus.DELIVERED)
      ) {
        await this.production.assertTransitionAllowed(tx, id, dto.status);
      }

      // U07: cierre exige saldo cero, gastos vigentes pagados y estimacion
      // restante en cero; cancelacion prohibida con cobros vigentes (ADR-07).
      if (dto.status === ProjectStatus.CLOSED) {
        await this.assertClosureConditions(tx, id, current);
      }
      if (dto.status === ProjectStatus.CANCELLED) {
        await this.assertNoPendingPayments(tx, id);
      }

      const data: Prisma.ProjectUpdateInput = { status: dto.status };
      if (dto.status === ProjectStatus.DELIVERED) {
        data.deliveredAt = new Date();
        data.closedAt = null;
      }
      if (dto.status === ProjectStatus.CLOSED) {
        data.closedAt = new Date();
      }
      if (dto.status === ProjectStatus.CANCELLED) {
        data.cancellationReason = dto.reason;
        data.deliveredAt = null;
        data.closedAt = null;
      }
      if (from === ProjectStatus.CLOSED) {
        // Reapertura: conserva el historial y vuelve a DELIVERED con entrega vigente.
        data.closedAt = null;
        data.cancellationReason = null;
      }
      if (from === ProjectStatus.DELIVERED && dto.status === ProjectStatus.ACTIVE) {
        data.deliveredAt = null;
        data.closedAt = null;
        data.cancellationReason = null;
      }

      const updated = await tx.project.update({ where: { id }, data });

      await tx.projectStatusEvent.create({
        data: { projectId: id, fromStatus: from, toStatus: dto.status, reason: dto.reason, actorId },
      });

      const progress = await this.production.projectProgressOf(id);
      return this.toOperational(updated, progress);
    });
  }

  /**
   * Condiciones de cierre (ADR-07/INT-07-08), evaluadas dentro de la misma
   * transaccion que cambia el estado y con la fila del proyecto bloqueada:
   * saldo pendiente cero, todos los gastos vigentes pagados y estimacion de
   * costo restante igual a cero (null no equivale a cero).
   */
  private async assertClosureConditions(
    tx: Prisma.TransactionClient,
    id: string,
    project: { saleAmount: Prisma.Decimal; saleTax: Prisma.Decimal; remainingCostEstimate: Prisma.Decimal | null },
  ): Promise<void> {
    const saleTotal = project.saleAmount.add(project.saleTax);
    const collected = await this.payments.collectedFor(id, tx);
    if (!collected.equals(saleTotal)) {
      throw AppException.conflict('PROJECT_NOT_SETTLED', 'El proyecto no puede cerrarse con saldo pendiente', {
        collected: collected.toFixed(2),
        saleTotal: saleTotal.toFixed(2),
        receivable: saleTotal.minus(collected).toFixed(2),
      });
    }
    const pendingExpenses = await tx.expense.count({
      where: { projectId: id, voidedAt: null, paidOn: null },
    });
    if (pendingExpenses > 0) {
      throw AppException.conflict(
        'PROJECT_PENDING_EXPENSES',
        'El proyecto no puede cerrarse con gastos vigentes pendientes de pago',
        { pendingExpenses },
      );
    }
    if (project.remainingCostEstimate === null) {
      throw AppException.conflict(
        'PROJECT_REMAINING_ESTIMATE_UNKNOWN',
        'El proyecto no puede cerrarse sin estimacion de costo restante en cero',
      );
    }
    if (!project.remainingCostEstimate.isZero()) {
      throw AppException.conflict(
        'PROJECT_REMAINING_ESTIMATE_NOT_ZERO',
        'El proyecto no puede cerrarse con estimacion de costo restante distinta de cero',
        { remainingCostEstimate: project.remainingCostEstimate.toFixed(2) },
      );
    }
  }

  /** Cancelacion prohibida con cobros vigentes; no se anula ni devuelve dinero (ADR-07). */
  private async assertNoPendingPayments(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const payments = await tx.payment.count({ where: { projectId: id, voidedAt: null } });
    if (payments > 0) {
      throw AppException.conflict(
        'PROJECT_HAS_PAYMENTS',
        'El proyecto no puede cancelarse con cobros vigentes; se requiere resolucion administrativa',
        { payments },
      );
    }
  }

  async statusEvents(id: string): Promise<StatusEventDto[]> {
    await this.assertExists(id);
    const events = await this.prisma.projectStatusEvent.findMany({
      where: { projectId: id },
      select: { id: true, projectId: true, fromStatus: true, toStatus: true, reason: true, actorId: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return events;
  }

  async financialChanges(id: string): Promise<FinancialChangeDto[]> {
    await this.assertExists(id);
    const changes = await this.prisma.projectFinancialChange.findMany({
      where: { projectId: id },
      select: { id: true, projectId: true, actorId: true, changedAt: true, beforeJson: true, afterJson: true },
      orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
    });
    return changes.map((change) => ({
      id: change.id,
      projectId: change.projectId,
      actorId: change.actorId,
      changedAt: change.changedAt,
      before: change.beforeJson as Record<string, unknown>,
      after: change.afterJson as Record<string, unknown>,
    }));
  }

  private async assertExists(id: string): Promise<void> {
    const project = await this.prisma.project.findUnique({ where: { id }, select: { id: true } });
    if (!project) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
  }

  private async assertValidResponsible(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { active: true } });
    if (!user || !user.active) {
      throw AppException.badRequest('INVALID_RESPONSIBLE', 'El responsable debe ser un usuario activo');
    }
  }
}
