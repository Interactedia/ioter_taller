import { Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, Role } from '@prisma/client';
import { PayablesService } from '../payables/payables.service';
import { ApplyPayment } from '../payables/payables.dto';
import { createHash, randomUUID } from 'node:crypto';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { Permission, roleHasPermission } from '../common/roles';
import {
  CreateExpenseDto,
  ExpenseDto,
  ExpenseTotalsDto,
  MarkExpensePaidDto,
  VoidExpenseDto,
} from './dto/expense.dto';
import { ExpenseQueryDto } from './dto/expense-query.dto';

/** Zona horaria operativa (env TZ); define "hoy" para rechazar fechas futuras (ADR-07). */
const OPERATIVE_TZ = 'America/Merida';

/** Estados de proyecto que admiten gastos: no terminales y con produccion iniciada (ADR-07). */
const EXPENSIBLE_STATUSES = ['ACTIVE', 'ON_HOLD', 'DELIVERED'] as const;

type Tx = Prisma.TransactionClient;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Hash normalizado del payload incluyendo el padre (ADR-06:76). */
function requestHashOf(projectId: string, dto: CreateExpenseDto): string {
  const normalized = [
    projectId,
    dto.categoryId,
    dto.itemId ?? '',
    dto.supplierId ?? '',
    dto.description.trim(),
    new Prisma.Decimal(dto.netAmount).toFixed(2),
    new Prisma.Decimal(dto.taxAmount).toFixed(2),
    new Prisma.Decimal(dto.nonRecoverableTax ?? '0').toFixed(2),
    dto.incurredOn.slice(0, 10),
    dto.paidOn?.slice(0, 10) ?? '',
    dto.reference?.trim() ?? '',
  ];
  if (!dto.receiptType && !dto.dueDate && !dto.treasuryAccountId && !dto.initialPayment) return sha256(normalized.join('|'));
  return sha256(JSON.stringify([...(dto.receiptType ? ['v3',dto.receiptType] : ['v2']), ...normalized, dto.dueDate, dto.treasuryAccountId?.toLowerCase(),
    dto.initialPayment && new Prisma.Decimal(dto.initialPayment).toFixed(2)]));
}

function todayOperative(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: OPERATIVE_TZ }).format(new Date());
}

function dayOf(value: string): string {
  return value.slice(0, 10);
}

const include = {
  payable: { select: { id: true, applications: {
    where: { operation: { reversal: null } }, select: { amount: true },
  } } },
};
type WithPayments = Prisma.ExpenseGetPayload<{ include: typeof include }>;

@Injectable()
export class ExpensesService {
  constructor(private readonly prisma: PrismaService, private readonly payables: PayablesService) {}

  toDto(expense: WithPayments): ExpenseDto {
    const gross = expense.netAmount.add(expense.taxAmount);
    const paid = expense.payable
      ? expense.payable.applications.reduce((sum, a) => sum.add(a.amount), new Prisma.Decimal(0))
      : expense.paidOn ? gross : new Prisma.Decimal(0);
    const tax = expense.taxAmount;
    const nonRecoverable = expense.nonRecoverableTax;
    return {
      id: expense.id,
      projectId: expense.projectId,
      itemId: expense.itemId,
      categoryId: expense.categoryId,
      supplierId: expense.supplierId,
      description: expense.description,
      netAmount: expense.netAmount.toFixed(2),
      taxAmount: tax.toFixed(2),
      recoverableTax: tax.minus(nonRecoverable).toFixed(2),
      nonRecoverableTax: nonRecoverable.toFixed(2),
      incurredOn: expense.incurredOn,
      paidOn: expense.paidOn,
      paymentStatus: expense.paidOn ? 'PAID' : paid.gt(0) ? 'PARTIAL' : 'PENDING',
      payableId: expense.payable?.id ?? null,
      paidAmount: paid.toFixed(2),
      outstanding: expense.voidedAt ? '0.00' : gross.minus(paid).toFixed(2),
      paidRecordedBy: expense.paidRecordedBy,
      paidRecordedAt: expense.paidRecordedAt,
      receiptType: expense.receiptType,
      reference: expense.reference,
      clientRequestId: expense.clientRequestId,
      createdBy: expense.createdBy,
      createdAt: expense.createdAt,
      voidedAt: expense.voidedAt,
      voidedBy: expense.voidedBy,
      voidReason: expense.voidReason,
    };
  }

  /**
   * Registra un gasto incurrido en el proyecto (ADR-07). El gasto forma parte del
   * costo directo aunque no este pagado. Idempotente por clientRequestId.
   */
  async create(
    projectId: string,
    dto: CreateExpenseDto,
    actorId: string,
    role: Role,
  ): Promise<{ expense: ExpenseDto; replayed: boolean }> {
    const net = new Prisma.Decimal(dto.netAmount);
    const tax = new Prisma.Decimal(dto.taxAmount);
    const nonRecoverable = new Prisma.Decimal(dto.nonRecoverableTax ?? '0');
    if (net.comparedTo(0) <= 0) {
      throw AppException.badRequest('EXPENSE_AMOUNT_INVALID', 'El importe neto debe ser estrictamente positivo');
    }
    if (tax.comparedTo(0) < 0 || nonRecoverable.comparedTo(0) < 0) {
      throw AppException.badRequest('EXPENSE_TAX_INVALID', 'Los importes de impuesto no pueden ser negativos');
    }
    if (nonRecoverable.comparedTo(tax) > 0) {
      throw AppException.badRequest(
        'EXPENSE_TAX_EXCEEDS',
        'El impuesto no recuperable no puede exceder el impuesto registrado',
      );
    }
    if (net.plus(tax).comparedTo(0) <= 0) {
      throw AppException.badRequest('EXPENSE_AMOUNT_INVALID', 'El total del gasto debe ser positivo');
    }
    const today = todayOperative();
    const incurredOn = dayOf(dto.incurredOn);
    if (incurredOn > today) {
      throw AppException.badRequest('EXPENSE_DATE_IN_FUTURE', 'La fecha del gasto no puede ser futura');
    }
    const total = net.add(tax);
    const initial = dto.initialPayment ? new Prisma.Decimal(dto.initialPayment) : total;
    if ((dto.paidOn || dto.treasuryAccountId || dto.initialPayment || dto.dueDate) &&
        (!roleHasPermission(role, Permission.PayablesWrite) || !roleHasPermission(role, Permission.TreasuryMovementsWrite))) {
      throw AppException.forbidden();
    }
    if ((dto.dueDate && dto.dueDate < incurredOn) || ((dto.initialPayment || dto.treasuryAccountId) && !dto.paidOn) ||
        (dto.initialPayment && !dto.treasuryAccountId) || !initial.gt(0) || initial.gt(total) ||
        (initial.lt(total) && !dto.dueDate)) {
      throw AppException.badRequest('EXPENSE_TERMS_INVALID', 'Verifica cuenta, importe, pago y vencimiento.');
    }
    if (dto.paidOn !== undefined) {
      this.assertPayableDate(dto.paidOn, incurredOn, today);
    }

    return this.prisma.$transaction(async (tx) => {
      // Bloquear el proyecto antes de leer o escribir (ADR-04/07); coordina gastos
      // concurrentes, anulaciones y transiciones de estado.
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      const hash = requestHashOf(projectId, dto);
      const existing = await this.resolveReplay(tx, dto.clientRequestId, hash);
      if (existing) {
        if (existing.createdBy !== actorId && !roleHasPermission(role, Permission.ExpensesRead)) throw AppException.forbidden();
        return { expense: this.toDto(existing), replayed: true };
      }

      if (!EXPENSIBLE_STATUSES.includes(locked[0].status as (typeof EXPENSIBLE_STATUSES)[number])) {
        throw AppException.conflict(
          'PROJECT_NOT_EXPENSIBLE',
          `No se pueden registrar gastos en un proyecto ${locked[0].status}`,
        );
      }

      const category = await tx.expenseCategory.findUnique({
        where: { id: dto.categoryId },
        select: { id: true, active: true },
      });
      if (!category) {
        throw AppException.notFound('EXPENSE_CATEGORY_NOT_FOUND', 'Categoria de gasto no encontrada');
      }
      if (!category.active) {
        throw AppException.conflict('EXPENSE_CATEGORY_ARCHIVED', 'La categoria de gasto esta archivada');
      }

      if (dto.supplierId) {
        const supplier = await tx.supplier.findUnique({
          where: { id: dto.supplierId },
          select: { id: true, archivedAt: true },
        });
        if (!supplier) {
          throw AppException.notFound('SUPPLIER_NOT_FOUND', 'Proveedor no encontrado');
        }
        if (supplier.archivedAt) {
          throw AppException.conflict('SUPPLIER_ARCHIVED', 'El proveedor esta archivado');
        }
      }

      if (dto.itemId) {
        const item = await tx.projectItem.findUnique({
          where: { id: dto.itemId },
          select: { id: true, projectId: true, status: true },
        });
        if (!item) {
          throw AppException.notFound('PROJECT_ITEM_NOT_FOUND', 'Partida no encontrada');
        }
        if (item.projectId !== projectId) {
          throw AppException.badRequest(
            'EXPENSE_ITEM_PROJECT_MISMATCH',
            'La partida no pertenece al proyecto indicado',
          );
        }
        if (item.status === 'CANCELLED') {
          throw AppException.conflict(
            'EXPENSE_ITEM_CANCELLED',
            'La partida esta cancelada y no admite nuevos cargos',
          );
        }
      }

      if (dto.paidOn && !dto.treasuryAccountId) {
        await this.requireLegacy(tx);
        if (dto.dueDate) throw AppException.badRequest('ACCOUNT_REQUIRED', 'Selecciona una cuenta.');
      }
      const legacyPaid = dto.paidOn && !dto.treasuryAccountId;
      const created = await tx.expense
        .create({
          data: {
            projectId,
            itemId: dto.itemId ?? null,
            categoryId: dto.categoryId,
            supplierId: dto.supplierId ?? null,
            description: dto.description.trim(),
            netAmount: net,
            taxAmount: tax,
            nonRecoverableTax: nonRecoverable,
            incurredOn: new Date(`${incurredOn}T00:00:00.000Z`),
            paidOn: legacyPaid ? new Date(`${dayOf(dto.paidOn!)}T00:00:00.000Z`) : null,
            paidRecordedBy: legacyPaid ? actorId : null,
            paidRecordedAt: legacyPaid ? new Date() : null,
            receiptType: dto.receiptType,
            reference: dto.reference?.trim() || null,
            clientRequestId: dto.clientRequestId,
            requestHash: hash,
            createdBy: actorId,
          },
        });
      if (dto.dueDate || dto.treasuryAccountId) {
        const payable = await tx.payable.create({ data: {
          expenseId: created.id, dueDate: new Date(dto.dueDate ?? dto.paidOn!), createdBy: actorId,
        } });
        if (dto.treasuryAccountId) {
          await this.apply(tx, payable.id, dto.treasuryAccountId, dto.paidOn!, initial, actorId, randomUUID());
        }
      }
      return { expense: await this.read(tx, created.id), replayed: false };
    }).catch(async error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.resolveReplay(this.prisma, dto.clientRequestId, requestHashOf(projectId, dto));
        if (winner && (winner.createdBy === actorId || roleHasPermission(role, Permission.ExpensesRead))) {
          return { expense: this.toDto(winner), replayed: true };
        }
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Solicitud duplicada.');
      }
      throw error;
    });
  }

  private async requireLegacy(tx: Tx) {
    await tx.$executeRaw`LOCK TABLE treasury_cutover IN SHARE MODE`;
    if (await tx.treasuryCutover.count()) {
      throw AppException.badRequest('ACCOUNT_REQUIRED', 'Selecciona la cuenta de pago.');
    }
  }

  private async read(tx: Tx, id: string) {
    return this.toDto(await tx.expense.findUniqueOrThrow({ where: { id }, include }));
  }

  private apply(tx: Tx, payableId: string, accountId: string, occurredOn: string, amount: Prisma.Decimal,
    actorId: string, clientRequestId: string) {
    const input = Object.assign(new ApplyPayment(), {
      accountId, occurredOn, amount: amount.toFixed(2), actorId, clientRequestId, reason: 'Pago de gasto',
    });
    return this.payables.post(payableId, input, actorId, undefined, tx);
  }

  async markPaid(id: string, dto: MarkExpensePaidDto, actorId: string): Promise<ExpenseDto> {
    const today = todayOperative();
    return this.prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({
        where: { id },
        select: { id: true, projectId: true, incurredOn: true, paidOn: true, voidedAt: true },
      });
      if (!expense) {
        throw AppException.notFound('EXPENSE_NOT_FOUND', 'Gasto no encontrado');
      }
      if (expense.voidedAt) {
        throw AppException.conflict('EXPENSE_VOIDED', 'El gasto esta anulado');
      }
      const incurredOn = expense.incurredOn.toISOString().slice(0, 10);
      this.assertPayableDate(dto.paidOn, incurredOn, today);

      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${expense.projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (!EXPENSIBLE_STATUSES.includes(locked[0].status as (typeof EXPENSIBLE_STATUSES)[number])) {
        throw AppException.conflict(
          'PROJECT_NOT_EXPENSIBLE',
          `No se puede registrar el pago de un gasto en un proyecto ${locked[0].status}`,
        );
      }

      const current = await tx.expense.findUniqueOrThrow({ where: { id }, include });
      if (current.voidedAt) throw AppException.conflict('EXPENSE_VOIDED', 'Gasto anulado.');
      if (dto.treasuryAccountId && dto.clientRequestId) {
        const prior = await tx.treasuryOperation.findUnique({
          where: { clientRequestId: dto.clientRequestId }, include: { application: true },
        });
        if (prior && (!prior.application || prior.application.payableId !== current.payable?.id)) {
          throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Clave utilizada.');
        }
        if (!prior && current.paidOn) throw AppException.conflict('EXPENSE_ALREADY_PAID', 'Gasto pagado.');
        const payable = current.payable ?? await tx.payable.create({ data: {
          expenseId: id, dueDate: new Date(dto.paidOn), createdBy: actorId,
        } });
        const amount = prior?.application?.amount ?? new Prisma.Decimal(this.toDto(current).outstanding);
        await this.apply(tx, payable.id, dto.treasuryAccountId, dto.paidOn, amount, actorId, dto.clientRequestId);
        return this.read(tx, id);
      }
      if (dto.treasuryAccountId || dto.clientRequestId) throw AppException.badRequest('PAYMENT_FIELDS_REQUIRED', 'Cuenta y clave obligatorias.');
      if (current.paidOn) throw AppException.conflict('EXPENSE_ALREADY_PAID', 'Gasto pagado.');
      if (current.payable) throw AppException.conflict('EXPENSE_HAS_PAYABLE', 'Selecciona cuenta y clave de pago.');
      await this.requireLegacy(tx);
      const updated = await tx.expense.update({
        include,
        where: { id },
        data: {
          paidOn: new Date(`${dayOf(dto.paidOn)}T00:00:00.000Z`),
          paidRecordedBy: actorId,
          paidRecordedAt: new Date(),
        },
      });
      return this.toDto(updated);
    });
  }

  /**
   * Anula el gasto con motivo, actor y fecha; conserva el registro y sus importes
   * originales y lo excluye de los costos vigentes (ADR-07).
   */
  async void(id: string, dto: VoidExpenseDto, actorId: string): Promise<ExpenseDto> {
    const reason = dto.reason.trim();
    if (reason.length === 0) {
      throw AppException.badRequest('EXPENSE_VOID_REASON_REQUIRED', 'El motivo de anulacion es obligatorio');
    }
    return this.prisma.$transaction(async (tx) => {
      const expense = await tx.expense.findUnique({
        where: { id },
        select: { id: true, projectId: true, voidedAt: true },
      });
      if (!expense) {
        throw AppException.notFound('EXPENSE_NOT_FOUND', 'Gasto no encontrado');
      }
      // No anular en CLOSED sin reabrir (ADR-07); CANCELLED solo corrige registro.
      // Bloquear el proyecto serializa la anulacion con el cierre.
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${expense.projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (locked[0].status === 'CLOSED') {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se pueden anular gastos de un proyecto cerrado');
      }
      if (expense.voidedAt) {
        throw AppException.conflict('EXPENSE_ALREADY_VOIDED', 'El gasto ya esta anulado');
      }
      if (await tx.paymentApplication.findFirst({ where: { payable: { expenseId: id }, operation: { reversal: null } } })) {
        throw AppException.conflict("EXPENSE_HAS_PAYMENTS", "Revierte los abonos vigentes antes de anular el gasto.");
      }
      const updated = await tx.expense.update({
        include,
        where: { id },
        data: { voidedAt: new Date(), voidedBy: actorId, voidReason: reason },
      });
      return this.toDto(updated);
    });
  }

  /**
   * Detalle de gasto. ADMIN y FINANCE consultan cualquiera; SUPERVISOR solo el
   * registro propio, sin listado ni costos consolidados (ADR-03/06).
   */
  async get(id: string, actorId: string, role: Role): Promise<ExpenseDto> {
    const canReadAll = roleHasPermission(role, Permission.ExpensesRead);
    const canReadOwn = roleHasPermission(role, Permission.ExpensesReadOwn);
    if (!canReadAll && !canReadOwn) {
      throw AppException.forbidden('FORBIDDEN', 'Permiso denegado');
    }
    const expense = await this.prisma.expense.findUnique({ where: { id }, include });
    if (!expense) {
      throw AppException.notFound('EXPENSE_NOT_FOUND', 'Gasto no encontrado');
    }
    if (!canReadAll && expense.createdBy !== actorId) {
      throw AppException.forbidden('FORBIDDEN', 'Permiso denegado');
    }
    return this.toDto(expense);
  }

  /**
   * Listado de gastos del proyecto con filtros (ADR-06:72) y totales de gastos
   * vigentes calculados en PostgreSQL. Los totales ignoran la paginacion.
   */
  async list(
    projectId: string,
    filters: ExpenseQueryDto,
    page: number,
    limit: number,
  ): Promise<{ items: ExpenseDto[]; page: number; limit: number; total: number; totals: ExpenseTotalsDto }> {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }

    const where = this.buildWhere(projectId, filters);
    const [total, expenses, totals] = await Promise.all([
      this.prisma.expense.count({ where }),
      this.prisma.expense.findMany({
        include,
        where,
        orderBy: [{ incurredOn: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.totalsOf(projectId),
    ]);

    return { items: expenses.map((e) => this.toDto(e)), page, limit, total, totals };
  }

  /**
   * Totales derivados de los gastos vigentes del proyecto; se calculan en PostgreSQL
   * y no se persisten (ADR-04). No dependen de los filtros del listado.
   */
  async totalsOf(projectId: string): Promise<ExpenseTotalsDto> {
    const rows = await this.prisma.$queryRaw<
      {
        total_net: Prisma.Decimal;
        total_tax: Prisma.Decimal;
        total_non_recoverable_tax: Prisma.Decimal;
        direct_cost: Prisma.Decimal;
        total_paid: Prisma.Decimal;
        total_pending: Prisma.Decimal;
      }[]
    >`
      SELECT
        COALESCE(SUM(net_amount), 0) AS total_net,
        COALESCE(SUM(tax_amount), 0) AS total_tax,
        COALESCE(SUM(non_recoverable_tax), 0) AS total_non_recoverable_tax,
        COALESCE(SUM(net_amount + non_recoverable_tax), 0) AS direct_cost,
        COALESCE(SUM(CASE WHEN paid_on IS NOT NULL THEN net_amount + tax_amount ELSE COALESCE(ap.applied, 0) END), 0) AS total_paid,
        COALESCE(SUM(CASE WHEN paid_on IS NULL THEN net_amount + tax_amount - COALESCE(ap.applied, 0) ELSE 0 END), 0) AS total_pending
      FROM expenses
      LEFT JOIN LATERAL (
        SELECT SUM(a.amount) AS applied FROM payables p
        JOIN payment_applications a ON a.payable_id = p.id
        WHERE p.expense_id = expenses.id AND NOT EXISTS (
          SELECT 1 FROM treasury_operations r WHERE r.reversal_of_id = a.operation_id
        )
      ) ap ON true
      WHERE project_id = ${projectId}::uuid
        AND voided_at IS NULL
    `;
    const row = rows[0];
    const totalTax = row.total_tax;
    const totalNonRecoverable = row.total_non_recoverable_tax;
    return {
      totalNet: row.total_net.toFixed(2),
      totalTax: totalTax.toFixed(2),
      totalRecoverableTax: totalTax.minus(totalNonRecoverable).toFixed(2),
      totalNonRecoverableTax: totalNonRecoverable.toFixed(2),
      directCost: row.direct_cost.toFixed(2),
      totalPaid: row.total_paid.toFixed(2),
      totalPending: row.total_pending.toFixed(2),
    };
  }

  /** Resuelve replay de idempotencia: misma clave y hash devuelve el registro existente. */
  private async resolveReplay(
    tx: Tx,
    clientRequestId: string,
    hash: string,
  ): Promise<WithPayments | null> {
    const existing = await tx.expense.findUnique({ where: { clientRequestId }, include });
    if (!existing) {
      return null;
    }
    if (existing.requestHash !== hash) {
      throw AppException.conflict(
        'IDEMPOTENCY_KEY_CONFLICT',
        'La clave de idempotencia ya fue usada con contenido diferente',
      );
    }
    // Replay de un gasto anulado devuelve el registro existente; no lo reactiva ni duplica.
    return existing;
  }

  /** Fecha de pago valida: no futura y no anterior al gasto. */
  private assertPayableDate(paidOn: string, incurredOn: string, today: string): void {
    const day = dayOf(paidOn);
    if (day > today) {
      throw AppException.badRequest('EXPENSE_PAID_DATE_IN_FUTURE', 'La fecha de pago no puede ser futura');
    }
    if (day < incurredOn) {
      throw AppException.badRequest(
        'EXPENSE_PAID_DATE_INVALID',
        'La fecha de pago no puede ser anterior al gasto',
      );
    }
  }

  private buildWhere(projectId: string, filters: ExpenseQueryDto): Prisma.ExpenseWhereInput {
    return {
      projectId,
      ...(filters.from !== undefined || filters.to !== undefined
        ? {
            incurredOn: {
              ...(filters.from !== undefined ? { gte: new Date(`${dayOf(filters.from)}T00:00:00.000Z`) } : {}),
              ...(filters.to !== undefined ? { lte: new Date(`${dayOf(filters.to)}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
      ...(filters.itemId ? { itemId: filters.itemId } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
      ...(filters.paid === true ? { paidOn: { not: null } } : {}),
      ...(filters.paid === false ? { paidOn: null } : {}),
      ...(filters.voided === true ? { voidedAt: { not: null } } : {}),
      ...(filters.voided === false ? { voidedAt: null } : {}),
    };
  }
}
