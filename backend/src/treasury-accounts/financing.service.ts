import { Injectable } from '@nestjs/common';
import { Prisma, FinancingEntry } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppException as Err } from '../common/errors';
import { PaginationQueryDto } from '../common/pagination';
import { Register, Charge, Statement, Principal, Msi } from './financing.dto';

const day = (d: Date) => d.toISOString().slice(0, 10);
const invalid = () =>
  Err.badRequest('FINANCING_INVALID', 'Datos incompatibles con el financiamiento o su origen.');
export function schedule(row: FinancingEntry) {
  // Keep the original day across short months. Distribute leftover cents first.
  const cents = row.amount.mul(100),
    base = cents.dividedToIntegerBy(row.months),
    extra = cents.mod(row.months).toNumber();
  return Array.from({ length: row.months }, (_, i) => {
    const d = new Date(row.dueDate);
    d.setUTCMonth(d.getUTCMonth() + i + 1, 0);
    d.setUTCDate(Math.min(d.getUTCDate(), row.dueDate.getUTCDate()));
    return {
      dueDate: day(d),
      amount: base
        .add(i < extra ? 1 : 0)
        .div(100)
        .toFixed(2),
    };
  });
}
@Injectable()
export class FinancingService {
  constructor(private db: PrismaService) {}
  async register(input: Register, actorId: string) {
    return this.db.$transaction(async (tx) => {
      const accountId = input.accountId.toLowerCase();
      await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${accountId}::uuid FOR UPDATE`;
      const a = await tx.treasuryAccount.findUnique({
        where: { id: accountId },
        include: { opening: true, financing: true },
      });
      if (!a) throw Err.notFound();
      if (a.financing?.kind === input.kind) return { id: a.financing.id };
      if (a.financing || a.archivedAt || !a.opening)
        throw Err.conflict(
          'FINANCING_ACCOUNT',
          'Se requiere una cuenta activa con apertura y sin otro financiamiento.',
        );
      if (a.type !== (input.kind === 'CARD' ? 'CARD' : 'CREDIT_LINE')) throw invalid();
      return tx.financing.create({ data: { accountId, kind: input.kind, actorId }, select: { id: true } });
    });
  }
  async list({ page = 1, limit = 25 }: PaginationQueryDto) {
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.financing.findMany({
          include: { account: { select: { name: true, archivedAt: true } } },
          orderBy: { id: 'asc' },
          skip: (page - 1) * limit,
          take: limit,
        });
        const sums = await tx.treasuryMovement.groupBy({
          by: ['accountId'],
          where: { accountId: { in: rows.map((r) => r.accountId) } },
          _sum: { amount: true },
        });
        return {
          page,
          limit,
          total: await tx.financing.count(),
          items: rows.map((r) => {
            const balance =
              sums.find((s) => s.accountId === r.accountId)?._sum.amount ?? new Prisma.Decimal(0);
            return {
              ...r,
              debt: Prisma.Decimal.max(0, balance.neg()).toFixed(2),
              creditBalance: Prisma.Decimal.max(0, balance).toFixed(2),
            };
          }),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async entries(financingId: string, { page = 1, limit = 25 }: PaginationQueryDto) {
    const where = { financingId };
    const [f, total, rows] = await this.db.$transaction(
      [
        this.db.financing.findUnique({ where: { id: financingId } }),
        this.db.financingEntry.count({ where }),
        this.db.financingEntry.findMany({
          where,
          orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
          include: {
            application: { select: { operation: { select: { reversal: { select: { id: true } } } } } },
            payable: {
              select: {
                generalExpenseId: true,
                expenseId: true,
                expense: { select: { projectId: true, voidedAt: true } },
                generalExpense: { select: { voidedAt: true } },
              },
            },
          },
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!f) throw Err.notFound();
    return {
      page,
      limit,
      total,
      items: rows.map((r) => {
        const inactive = !!(
          r.application?.operation.reversal ||
          r.payable?.expense?.voidedAt ||
          r.payable?.generalExpense?.voidedAt
        );
        return {
          id: r.id,
          kind: r.kind,
          actorId: r.actorId,
          createdAt: r.createdAt,
          dueDate: day(r.dueDate),
          cutoff: r.cutoff && day(r.cutoff),
          minimum: r.minimum?.toFixed(2),
          amount: r.amount.toFixed(2),
          payableId: r.payableId,
          applicationId: r.applicationId,
          projectId: r.payable?.expense?.projectId,
          expenseId: r.payable?.expenseId,
          generalExpenseId: r.payable?.generalExpenseId,
          inactive,
          schedule: !inactive && ['MSI', 'PRINCIPAL'].includes(r.kind) ? schedule(r) : [],
        };
      }),
    };
  }
  async add(financingId: string, input: Charge | Statement | Principal | Msi, actorId: string) {
    const clientRequestId = input.clientRequestId.toLowerCase();
    const normalized = Object.entries(input)
      .filter(([k]) => k !== 'clientRequestId')
      .sort()
      .map(([k, v]) => [
        k,
        ['amount', 'minimum', 'noInterestPayment'].includes(k)
          ? new Prisma.Decimal(v).toFixed(2)
          : k.endsWith('Id')
            ? v.toLowerCase()
            : v,
      ]);
    const kind =
      input instanceof Charge
        ? input.kind
        : input instanceof Msi
          ? 'MSI'
          : input instanceof Statement
            ? 'STATEMENT'
            : 'PRINCIPAL';
    const requestHash = createHash('sha256')
      .update(JSON.stringify([financingId, kind, normalized]))
      .digest('hex');
    try {
      return await this.db.$transaction(async (tx) => {
        const f = await tx.financing.findUnique({ where: { id: financingId } });
        if (!f) throw Err.notFound();
        // Serialize classification across financing accounts, in FIN06 lock order.
        const payableId =
          input instanceof Charge
            ? input.payableId
            : input instanceof Msi
              ? (
                  await tx.paymentApplication.findUnique({
                    where: { id: input.applicationId },
                    select: { payableId: true },
                  })
                )?.payableId
              : undefined;
        if (payableId) await tx.$queryRaw`SELECT id FROM payables WHERE id=${payableId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${f.accountId}::uuid FOR UPDATE`;
        const prior = await tx.financingEntry.findUnique({ where: { clientRequestId } });
        if (prior) {
          if (prior.requestHash !== requestHash)
            throw Err.conflict('FINANCING_REPLAY', 'El identificador ya tiene otros datos.');
          return { id: prior.id };
        }
        const a = await tx.treasuryAccount.findUniqueOrThrow({ where: { id: f.accountId } });
        if (a.archivedAt) throw Err.conflict('TREASURY_ACCOUNT_ARCHIVED', 'Cuenta archivada.');
        const base = { financingId, clientRequestId, actorId, requestHash, kind } as const;
        let data: Prisma.FinancingEntryUncheckedCreateInput;
        if (input instanceof Charge) {
          const p = await tx.payable.findUnique({
            where: { id: input.payableId },
            include: {
              expense: true,
              generalExpense: true,
              applications: { include: { installment: true, operation: { include: { reversal: true } } } },
            },
          });
          const expense = p?.expense ?? p?.generalExpense;
          if (
            !p ||
            !expense ||
            expense.voidedAt ||
            p.applications.some((x) => x.installment && !x.operation.reversal)
          )
            throw invalid();
          data = {
            ...base,
            payableId: p.id,
            amount: expense.netAmount.add(expense.taxAmount),
            dueDate: p.dueDate,
          };
        } else {
          const dueDate = new Date(input.dueDate);
          if (input instanceof Statement) {
            if (
              f.kind !== 'CARD' ||
              input.cutoff >= input.dueDate ||
              new Prisma.Decimal(input.minimum).gt(input.noInterestPayment)
            )
              throw invalid();
            data = {
              ...base,
              dueDate,
              amount: input.noInterestPayment,
              minimum: input.minimum,
              cutoff: new Date(input.cutoff),
            };
          } else if (input instanceof Msi) {
            const app = await tx.paymentApplication.findUnique({
              where: { id: input.applicationId },
              include: {
                payable: { include: { charge: true } },
                operation: { include: { reversal: true, movements: true } },
              },
            });
            if (
              f.kind !== 'CARD' ||
              !app ||
              app.payable.charge ||
              app.operation.reversal ||
              app.operation.occurredOn > dueDate ||
              app.amount.mul(100).lt(input.months) ||
              !app.operation.movements.some((m) => m.accountId === a.id && m.amount.eq(app.amount.neg()))
            )
              throw invalid();
            data = { ...base, dueDate, amount: app.amount, applicationId: app.id, months: input.months };
          } else {
            if (f.kind === 'CARD' || new Prisma.Decimal(input.amount).isZero()) throw invalid();
            data = { ...base, dueDate, amount: input.amount };
          }
        }
        return tx.financingEntry.create({ data, select: { id: true } });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw Err.conflict('FINANCING_DUPLICATE', 'Corte u origen ya registrado.');
      throw e;
    }
  }
}
