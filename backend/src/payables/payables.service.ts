import { allocateNewPurchase } from '../vat/allocation';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { checkPosition } from '../treasury-accounts/movements.service';
import { ReverseInput } from '../treasury-accounts/operations.dto';
import { ApplyPayment, CreatePayable, PayableView } from './payables.dto';

type Tx = Prisma.TransactionClient;
const day = (d: Date) => d.toISOString().slice(0, 10);
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
export const payableInclude = {
  generalExpense: true,
  expense: true,
  applications: {
    orderBy: { id: 'asc' as const },
    include: { operation: { include: { movements: true, reversal: { select: { id: true } } } } },
  },
};
type Row = Prisma.PayableGetPayload<{include: typeof payableInclude}>;

function totals(row: Row) {
  const source = row.expense ?? row.generalExpense!;
  const total = source.netAmount.add(source.taxAmount);
  const active = row.applications.filter(a => !a.operation.reversal);
  const paid = active.reduce((sum, a) => sum.add(a.amount), new Prisma.Decimal(0));
  return { total, active, paid, outstanding: total.minus(paid) };
}

export function view(row: Row): PayableView {
  const { total, paid, outstanding } = totals(row);
  const { supplierId, description } = row.expense ?? row.generalExpense!;
  const projectId = row.expense?.projectId ?? null;
  return {
    id: row.id, expenseId: row.expenseId, generalExpenseId: row.generalExpenseId, projectId, supplierId, description,
    dueDate: day(row.dueDate), total: total.toFixed(2), paid: paid.toFixed(2),
    outstanding: outstanding.toFixed(2), overdue: outstanding.gt(0) && day(row.dueDate) < today(),
    status: paid.isZero() ? 'PENDING' : outstanding.isZero() ? 'PAID' : 'PARTIAL',
    applications: row.applications.map(a => ({
      id: a.id, amount: a.amount.toFixed(2), occurredOn: day(a.operation.occurredOn),
      operationId: a.operationId, accountId: a.operation.movements[0].accountId,
      reversalId: a.operation.reversal?.id ?? null,
    })),
  };
}

async function lockSource(tx: Tx, expenseId: string, reversing = false) {
  const source = await tx.expense.findUnique({ where: { id: expenseId }, select: { projectId: true } });
  if (!source) throw AppException.notFound();
  const [project] = await tx.$queryRaw<{status:string}[]>`
    SELECT status FROM projects WHERE id = ${source.projectId}::uuid FOR UPDATE`;
  const expense = await tx.expense.findUniqueOrThrow({ where: { id: expenseId } });
  if (expense.voidedAt || project.status === 'CLOSED' ||
      (!reversing && !['ACTIVE','ON_HOLD','DELIVERED'].includes(project.status))) {
    throw AppException.conflict('PAYABLE_SOURCE_INVALID', 'Gasto anulado o proyecto no disponible.');
  }
  return expense;
}

export async function lockGeneral(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM general_expenses WHERE id = ${id}::uuid FOR UPDATE`;
  const row = await tx.generalExpense.findUnique({ where: { id } });
  if (!row) throw AppException.notFound();
  if (row.voidedAt) throw AppException.conflict('GENERAL_VOID', 'Gasto general anulado.');
  return row;
}

@Injectable()
export class PayablesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreatePayable, createdBy: string) {
    return this.prisma.$transaction(async tx => {
      const expense = await lockSource(tx, dto.expenseId);
      if (expense.paidOn || await tx.payable.findUnique({ where: { expenseId: expense.id } })) {
        throw AppException.conflict('PAYABLE_EXISTS_OR_PAID', 'Gasto ya liquidado o con obligación registrada.');
      }
      const dueDate = new Date(dto.dueDate);
      if (dueDate < expense.incurredOn) throw AppException.badRequest('DUE_DATE_INVALID', 'Vencimiento anterior al gasto.');
      return view(await tx.payable.create({ data: { expenseId: expense.id, dueDate, createdBy }, include: payableInclude }));
    });
  }

  async get(id: string, tx: Tx = this.prisma) {
    const row = await tx.payable.findFirst({ where: { id, OR: [{ expense: { voidedAt: null } }, { generalExpense: { voidedAt: null } }] }, include: payableInclude });
    if (!row) throw AppException.notFound();
    return view(row);
  }

  async list({ page = DEFAULT_PAGE, limit = DEFAULT_LIMIT }: PaginationQueryDto) {
    const where = { OR: [{ expense: { voidedAt: null } }, { generalExpense: { voidedAt: null } }] };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.payable.findMany({ where, include: payableInclude, skip: (page - 1) * limit, take: limit,
        orderBy: [{ dueDate: 'asc' }, { id: 'asc' }] }),
      this.prisma.payable.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(view), total, page, limit };
  }

  async post(id: string, input: ApplyPayment | ReverseInput, actorId: string, applicationId?: string, parent?: Tx) {
    const { clientRequestId, reason } = input;
    const payment = input instanceof ApplyPayment ? input : undefined;
    const requested = payment && new Prisma.Decimal(payment.amount);
    const occurredOn = new Date(input.occurredOn);
    if (input.occurredOn > today() || (requested && !requested.gt(0))) {
      throw AppException.badRequest('APPLICATION_INVALID', 'Importe o fecha inválidos.');
    }
    const payload = ['payable', id.toLowerCase(), actorId, applicationId, payment?.accountId.toLowerCase(),
      requested?.toFixed(2), input.occurredOn, reason];
    const requestHash = 'v1:' + createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const replay = async (tx: Tx) => {
      const prior = await tx.treasuryOperation.findUnique({ where: { clientRequestId } });
      if (prior && prior.requestHash !== requestHash) {
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Contenido diferente para la misma clave.');
      }
      return prior ? this.get(id, tx) : null;
    };
    const execute = async (tx: Tx) => {
        const source = await tx.payable.findUnique({ where: { id }, select: { expenseId: true, generalExpenseId: true } });
        if (!source) throw AppException.notFound();
        const expense = source.expenseId
          ? await lockSource(tx, source.expenseId, Boolean(applicationId))
          : await lockGeneral(tx, source.generalExpenseId!);
        await tx.$queryRaw`SELECT id FROM payables WHERE id = ${id}::uuid FOR UPDATE`;
        const prior = await replay(tx);
        if (prior) return prior;
        const row = await tx.payable.findUniqueOrThrow({ where: { id }, include: payableInclude });
        const { active, outstanding } = totals(row);
        const original = active.find(a => a.id === applicationId);
        if (applicationId && (!original || occurredOn < original.operation.occurredOn)) {
          throw AppException.conflict('APPLICATION_NOT_REVERSIBLE', 'Abono no reversible.');
        }
        if (requested?.gt(outstanding)) throw AppException.conflict('PAYABLE_OVERPAYMENT', 'Importe superior al saldo.');
        const accountId = original ? original.operation.movements[0].accountId : payment!.accountId;
        const delta = original ? original.amount : requested!.negated();
        await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id = ${accountId}::uuid FOR UPDATE`;
        const account = await tx.treasuryAccount.findUnique({ where: { id: accountId }, include: { opening: true } });
        if (!account?.opening || account.archivedAt || occurredOn < account.opening.occurredOn || occurredOn < expense.incurredOn) {
          throw AppException.conflict('PAYABLE_ACCOUNT_INVALID', 'Cuenta o fecha no disponible para este gasto.');
        }
        await checkPosition(tx, account, input.occurredOn, delta);
        const operation = await tx.treasuryOperation.create({ data: {
          clientRequestId, requestHash, actorId, reason, occurredOn, reversalOfId: original?.operationId,
          movements: { create: { accountId, amount: delta } },
          application: original ? undefined : { create: { payableId: id, amount: requested! } },
        }, include: { application: true } });
        if (operation.application) await allocateNewPurchase(tx, id, operation.application.id);
        const updated = await tx.payable.findUniqueOrThrow({ where: { id }, include: payableInclude });
        const result = totals(updated);
        const paidOn = result.outstanding.isZero()
          ? new Date(Math.max(...result.active.map(a => a.operation.occurredOn.getTime()))) : null;
        if (source.expenseId) await tx.expense.update({ where: { id: expense.id }, data: {
          paidOn, paidRecordedBy: paidOn ? actorId : null, paidRecordedAt: paidOn ? new Date() : null,
        } });
        return view(updated);
    };
    if (parent) return execute(parent);
    try {
      return await this.prisma.$transaction(execute);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const previous = await replay(this.prisma);
        if (previous) return previous;
      }
      throw error;
    }
  }
}

