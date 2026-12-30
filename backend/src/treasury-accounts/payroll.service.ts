import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException as ErrorApi } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { Accrue, PayrollPayment, PayrollQuery, ProductivityQuery } from './payroll.dto';
import { ReverseInput } from './operations.dto';
import { checkPosition } from './movements.service';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
const day = (d: Date) => d.toISOString().slice(0, 10);
const hash = (data: unknown[]) => createHash('sha256').update(JSON.stringify(data)).digest('hex');
const duplicate = () => ErrorApi.conflict('IDEMPOTENCY_KEY_CONFLICT', 'La clave ya tiene otro contenido.');
const invalid = () => ErrorApi.badRequest('PAYROLL_INVALID', 'Verifica el importe y las fechas de nómina.');
const include = {
  worker: { select: { name: true } },
  operations: { include: { movements: true }, orderBy: { createdAt: 'asc' as const } },
};
type Row = Prisma.PayrollGetPayload<{ include: typeof include }>;
function summary(r: Row) {
  const paid = r.operations.reduce((sum, o) => sum.minus(o.movements[0].amount), new Prisma.Decimal(0));
  const outstanding = r.voidedAt ? new Prisma.Decimal(0) : r.amount.minus(paid);
  return {
    id: r.id,
    workerId: r.workerId,
    name: r.worker.name,
    startsOn: day(r.startsOn),
    endsOn: day(r.endsOn),
    dueDate: day(r.dueDate),
    amount: r.amount.toFixed(2),
    paid: paid.toFixed(2),
    outstanding: outstanding.toFixed(2),
    status: r.voidedAt ? 'VOID' : outstanding.isZero() ? 'PAID' : paid.isZero() ? 'PENDING' : 'PARTIAL',
    overdue: outstanding.gt(0) && day(r.dueDate) < today(),
  };
}
async function lock(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM payroll WHERE id=${id}::uuid FOR UPDATE`;
  const r = await tx.payroll.findUnique({ where: { id }, include });
  if (!r) throw ErrorApi.notFound();
  return r;
}
@Injectable()
export class PayrollService {
  constructor(private db: PrismaService) {}
  async productivity({ from, to, workerId, page = 1, limit = 25 }: ProductivityQuery) {
    if (from > to) throw ErrorApi.badRequest('INVALID_RANGE', 'El inicio supera el fin del periodo.');
    const start = new Date(from),
      end = new Date(to);
    const periods = { voidedAt: null, startsOn: { lte: end }, endsOn: { gte: start } };
    const hours = { voidedAt: null, workedOn: { gte: start, lte: end } };
    const where = { id: workerId, OR: [{ payroll: { some: periods } }, { timeEntries: { some: hours } }] };
    return this.db.$transaction(
      async (tx) => {
        const total = await tx.worker.count({ where });
        const workers = await tx.worker.findMany({
          where,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * limit,
          take: limit,
          select: {
            id: true,
            name: true,
            payroll: { where: periods, select: { startsOn: true, endsOn: true, amount: true } },
          },
        });
        const ids = workers.map((w) => w.id);
        const entries = await tx.timeEntry.groupBy({
          by: ['workerId', 'projectId', 'workedOn'],
          where: { ...hours, workerId: { in: ids } },
          _sum: { minutes: true, laborCost: true },
        });
        const projects = await tx.project.findMany({
          where: { id: { in: [...new Set(entries.map((e) => e.projectId))] } },
          select: { id: true, name: true },
        });
        const names = new Map(projects.map((p) => [p.id, p.name]));
        const items = workers.map((w) => {
          const partial = w.payroll.some((p) => p.startsOn < start || p.endsOn > end);
          const accrued = w.payroll.reduce((s, p) => s.plus(p.amount), new Prisma.Decimal(0));
          const breakdown = new Map<string, { minutes: number; cost: Prisma.Decimal }>();
          let minutes = 0,
            uncoveredMinutes = 0,
            assigned = new Prisma.Decimal(0);
          for (const e of entries) {
            if (e.workerId !== w.id) continue;
            const n = e._sum.minutes ?? 0,
              cost = e._sum.laborCost ?? new Prisma.Decimal(0);
            minutes += n;
            assigned = assigned.plus(cost);
            if (!w.payroll.some((p) => p.startsOn <= e.workedOn && p.endsOn >= e.workedOn))
              uncoveredMinutes += n;
            const prior = breakdown.get(e.projectId);
            breakdown.set(e.projectId, {
              minutes: (prior?.minutes ?? 0) + n,
              cost: cost.plus(prior?.cost ?? 0),
            });
          }
          const comparable = !partial && uncoveredMinutes === 0 && accrued.gt(0);
          const difference = comparable ? accrued.minus(assigned) : null;
          return {
            workerId: w.id,
            name: w.name,
            minutes,
            uncoveredMinutes,
            partialPeriod: partial,
            periodCount: w.payroll.length,
            accrued: partial || !w.payroll.length ? null : accrued.toFixed(2),
            allocated: assigned.toFixed(2),
            difference: difference?.toFixed(2) ?? null,
            allocationPercent: comparable ? assigned.mul(100).div(accrued).toFixed(2) : null,
            needsReview: !comparable || minutes === 0 || assigned.gt(accrued),
            projects: [...breakdown]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([projectId, v]) => ({
                projectId,
                name: names.get(projectId),
                minutes: v.minutes,
                allocated: v.cost.toFixed(2),
              })),
          };
        });
        return { from, to, page, limit, total, items };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async list({ page = 1, limit = 25, workerId }: PayrollQuery) {
    const where = { workerId };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.payroll.findMany({
          where,
          include,
          orderBy: [{ endsOn: 'desc' }, { id: 'asc' }],
          take: limit,
          skip: (page - 1) * limit,
        }),
        this.db.payroll.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { page, limit, total, items: rows.map(summary) };
  }
  async get(id: string) {
    return this.db.$transaction(
      async (tx) => {
        const r = await tx.payroll.findUnique({ where: { id }, include });
        if (!r) throw ErrorApi.notFound();
        const time = await tx.timeEntry.aggregate({
          where: { workerId: r.workerId, workedOn: { gte: r.startsOn, lte: r.endsOn }, voidedAt: null },
          _sum: { laborCost: true },
        });
        const assigned = time._sum.laborCost ?? new Prisma.Decimal(0);
        const difference = r.voidedAt ? null : r.amount.minus(assigned);
        return {
          ...summary(r),
          reason: r.reason,
          createdBy: r.createdBy,
          createdAt: r.createdAt,
          voidedAt: r.voidedAt,
          voidedBy: r.voidedBy,
          voidReason: r.voidReason,
          allocated: assigned.toFixed(2),
          difference: difference?.toFixed(2) ?? null,
          needsReview: difference?.lt(0) ?? false,
          operations: r.operations.map((o) => ({
            id: o.id,
            accountId: o.movements[0].accountId,
            amount: o.movements[0].amount.toFixed(2),
            reversalOfId: o.reversalOfId,
            actorId: o.actorId,
            reason: o.reason,
            occurredOn: day(o.occurredOn),
            createdAt: o.createdAt,
          })),
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }
  async create(input: Accrue, createdBy: string) {
    const { reason, clientRequestId } = input,
      workerId = input.workerId.toLowerCase();
    const amount = new Prisma.Decimal(input.amount);
    if (
      amount.lte(0) ||
      input.endsOn > today() ||
      input.startsOn > input.endsOn ||
      input.endsOn > input.dueDate
    )
      throw invalid();
    const startsOn = new Date(input.startsOn),
      endsOn = new Date(input.endsOn),
      dueDate = new Date(input.dueDate);
    const requestHash = hash([createdBy, workerId, startsOn, endsOn, dueDate, amount.toFixed(2), reason]);
    return this.write(async (tx) => {
      const workers = await tx.$queryRaw<
        { id: string }[]
      >`SELECT id FROM workers WHERE id=${workerId}::uuid FOR UPDATE`;
      if (!workers.length) throw ErrorApi.notFound();
      const prior = await tx.payroll.findUnique({ where: { clientRequestId } });
      if (prior) {
        if (prior.requestHash !== requestHash) throw duplicate();
        return { id: prior.id };
      }
      if (
        await tx.payroll.findFirst({
          where: { workerId, voidedAt: null, startsOn: { lte: endsOn }, endsOn: { gte: startsOn } },
        })
      )
        throw ErrorApi.conflict('PAYROLL_OVERLAP', 'Ya existe una nómina vigente para esas fechas.');
      return tx.payroll.create({
        data: {
          workerId,
          createdBy,
          startsOn,
          endsOn,
          dueDate,
          amount,
          reason,
          clientRequestId,
          requestHash,
        },
        select: { id: true },
      });
    });
  }
  async cancel(id: string, voidReason: string, voidedBy: string) {
    return this.write(async (tx) => {
      const row = await lock(tx, id);
      if (row.voidedAt || summary(row).paid !== '0.00')
        throw ErrorApi.conflict('PAYROLL_VOID_INVALID', 'Nómina anulada o con pagos vigentes.');
      return tx.payroll.update({
        where: { id },
        data: { voidedAt: new Date(), voidedBy, voidReason },
        select: { id: true },
      });
    });
  }
  async pay(id: string, input: PayrollPayment | ReverseInput, actorId: string, reversalOfId?: string) {
    const { clientRequestId, reason } = input,
      occurredOn = new Date(input.occurredOn);
    const payment = input instanceof PayrollPayment ? input : null;
    const value = payment && new Prisma.Decimal(payment.amount);
    if (input.occurredOn > today() || value?.lte(0)) throw invalid();
    const requestHash =
      'p1:' +
      hash([
        actorId,
        id,
        reversalOfId,
        payment?.accountId.toLowerCase(),
        value?.toFixed(2),
        input.occurredOn,
        reason,
      ]);
    return this.write(async (tx) => {
      const row = await lock(tx, id);
      const prior = await tx.treasuryOperation.findUnique({ where: { clientRequestId } });
      if (prior) {
        if (prior.requestHash !== requestHash) throw duplicate();
        return { id: prior.id };
      }
      if (row.voidedAt || occurredOn < row.endsOn)
        throw ErrorApi.conflict('PAYROLL_STATE', 'Nómina anulada o pago previo al devengo.');
      const original = row.operations.find((o) => o.id === reversalOfId);
      if (reversalOfId && !original) throw ErrorApi.notFound();
      if (
        original &&
        (original.reversalOfId ||
          original.occurredOn > occurredOn ||
          row.operations.some((o) => o.reversalOfId === original.id))
      )
        throw ErrorApi.conflict('REVERSAL_INVALID', 'No se puede revertir este pago.');
      const amount = original ? original.movements[0].amount.neg() : value!.neg();
      const accountId = original?.movements[0].accountId ?? payment!.accountId.toLowerCase();
      await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${accountId}::uuid FOR UPDATE`;
      const account = await tx.treasuryAccount.findUnique({
        where: { id: accountId },
        include: { opening: true },
      });
      if (
        !account ||
        account.archivedAt ||
        !account.opening ||
        account.opening.occurredOn > occurredOn ||
        !['BANK', 'CASH'].includes(account.type)
      )
        throw ErrorApi.conflict('PAYROLL_ACCOUNT', 'Usa banco o caja con apertura vigente.');
      await checkPosition(tx, account, input.occurredOn, amount);
      const op = await tx.treasuryOperation.create({
        data: {
          payrollId: id,
          clientRequestId,
          requestHash,
          actorId,
          occurredOn,
          reason,
          reversalOfId,
          movements: { create: { accountId, amount } },
        },
        select: { id: true },
      });
      const [bounds] = await tx.$queryRaw<
        { high: Prisma.Decimal }[]
      >`SELECT max(paid) AS high FROM (SELECT sum(-m.amount) OVER (ORDER BY o.occurred_on) AS paid FROM treasury_operations o JOIN treasury_movements m ON m.operation_id=o.id WHERE o.payroll_id=${id}::uuid) t`;
      if (bounds.high.gt(row.amount))
        throw ErrorApi.conflict('PAYROLL_OVERPAID', 'El pago excede el saldo de nómina.');
      return op;
    });
  }
  private async write(fn: (tx: Prisma.TransactionClient) => Promise<{ id: string }>) {
    try {
      return await this.db.$transaction(fn);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw duplicate();
      throw e;
    }
  }
}
