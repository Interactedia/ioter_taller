import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { Prisma, RecurringExpense } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { Amounts, OccurrenceQuery, RecurrenceInput } from './recurrences.dto';
import { GeneralService } from './general.service';

type Tx = Prisma.TransactionClient;
const day = (d: Date) => d.toISOString().slice(0, 10);
const today = () =>
  new Date(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date()));
export function following(r: RecurringExpense) {
  const year = r.nextOn.getUTCFullYear(),
    month = r.nextOn.getUTCMonth() + r.intervalMonths;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(last, r.startsOn.getUTCDate())));
}
export function due(date: Date, days: number) {
  const d = new Date(date);
  d.setUTCDate(d.getUTCDate() + days);
  return day(d);
}
function amounts(input: Amounts) {
  const netAmount = new Prisma.Decimal(input.netAmount);
  const taxAmount = new Prisma.Decimal(input.taxAmount);
  const nonRecoverableTax = new Prisma.Decimal(input.nonRecoverableTax ?? '0');
  if (!netAmount.gt(0) || netAmount.add(taxAmount).gte('1000000000000') || nonRecoverableTax.gt(taxAmount))
    throw AppException.badRequest('RECURRENCE_AMOUNT', 'Importes inválidos.');
  return { netAmount, taxAmount, nonRecoverableTax };
}
function fixed(r: RecurringExpense) {
  return r.netAmount
    ? {
        netAmount: r.netAmount.toFixed(2),
        taxAmount: r.taxAmount!.toFixed(2),
        nonRecoverableTax: r.nonRecoverableTax!.toFixed(2),
      }
    : null;
}
function present(r: RecurringExpense) {
  return {
    id: r.id,
    categoryId: r.categoryId,
    supplierId: r.supplierId,
    description: r.description,
    intervalMonths: r.intervalMonths,
    startsOn: day(r.startsOn),
    dueDays: r.dueDays,
    fixed: fixed(r),
    nextOn: r.stoppedAt ? null : day(r.nextOn),
    createdBy: r.createdBy,
    createdAt: r.createdAt,
    stoppedAt: r.stoppedAt,
    stoppedBy: r.stoppedBy,
    stopReason: r.stopReason,
  };
}

@Injectable()
export class RecurrencesService implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private busy = false;
  private readonly log = new Logger(RecurrencesService.name);
  constructor(
    private db: PrismaService,
    private general: GeneralService,
  ) {}

  onApplicationBootstrap() {
    void this.scan();
    // Startup catches up missed dates. Polling also retries temporary failures.
    this.timer = setInterval(() => void this.scan(), 60_000);
    this.timer.unref();
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }

  private async scan() {
    if (this.busy) return;
    this.busy = true;
    try {
      const cutoff = today();
      let after: string | undefined;
      for (;;) {
        const batch: { id: string }[] = await this.db.recurringExpense.findMany({
          where: { stoppedAt: null, nextOn: { lte: cutoff }, id: after ? { gt: after } : undefined },
          orderBy: { id: 'asc' },
          take: 100,
          select: { id: true },
        });
        if (!batch.length) break;
        for (const { id } of batch) {
          try {
            // Bound each transaction to one period and resume long backlogs next scan.
            for (let n = 0; n < 24; n++) {
              const more = await this.db.$transaction(async (tx) => {
                const r = await this.lock(tx, id);
                if (r.stoppedAt || r.nextOn > cutoff) return false;
                return (await this.generate(tx, r)).nextOn <= cutoff;
              });
              if (!more) break;
            }
          } catch {
            this.log.error('No se pudo generar la recurrencia ' + id);
          }
        }
        after = batch[batch.length - 1].id;
      }
    } catch {
      this.log.error('No se pudo revisar el calendario de gastos.');
    } finally {
      this.busy = false;
    }
  }

  private async lock(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT id FROM recurring_expenses WHERE id=${id}::uuid FOR UPDATE`;
    const row = await tx.recurringExpense.findUnique({ where: { id } });
    if (!row) throw AppException.notFound();
    return row;
  }

  private async issue(tx: Tx, r: RecurringExpense, date: Date, input: Amounts, actor: string) {
    const result = await this.general.create(
      {
        categoryId: r.categoryId,
        supplierId: r.supplierId ?? undefined,
        description: r.description,
        clientRequestId: randomUUID(),
        incurredOn: day(date),
        dueDate: due(date, r.dueDays),
        netAmount: input.netAmount,
        taxAmount: input.taxAmount,
        nonRecoverableTax: input.nonRecoverableTax,
      },
      actor,
      tx,
    );
    return result.id;
  }

  private async generate(tx: Tx, r: RecurringExpense) {
    const input = fixed(r);
    const generalExpenseId = input ? await this.issue(tx, r, r.nextOn, input, r.createdBy) : null;
    await tx.expenseOccurrence.create({
      data: { recurringExpenseId: r.id, scheduledOn: r.nextOn, generalExpenseId },
    });
    return tx.recurringExpense.update({ where: { id: r.id }, data: { nextOn: following(r) } });
  }

  async create(input: RecurrenceInput, createdBy: string) {
    const { categoryId, supplierId, intervalMonths, dueDays, clientRequestId } = input;
    const description = input.description.trim(),
      startsOn = new Date(input.startsOn);
    const money = input.fixed ? amounts(input.fixed) : undefined;
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify([
          createdBy,
          categoryId,
          supplierId,
          description,
          intervalMonths,
          dueDays,
          startsOn,
          money,
        ]),
      )
      .digest('hex');
    const replay = async () => {
      const row = await this.db.recurringExpense.findUnique({ where: { clientRequestId } });
      if (!row) return null;
      if (row.requestHash !== requestHash)
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Solicitud diferente.');
      return present(row);
    };
    const previous = await replay();
    if (previous) return previous;
    if (!description || startsOn < today())
      throw AppException.badRequest(
        'RECURRENCE_INVALID',
        'Indica un concepto y una fecha inicial de hoy o posterior.',
      );
    try {
      return await this.db.$transaction(async (tx) => {
        if (
          !(await tx.expenseCategory.count({ where: { id: categoryId, active: true } })) ||
          (supplierId && !(await tx.supplier.count({ where: { id: supplierId, archivedAt: null } })))
        )
          throw AppException.badRequest('RECURRENCE_CATALOG', 'Categoría o proveedor no disponible.');
        let row = await tx.recurringExpense.create({
          data: {
            createdBy,
            categoryId,
            supplierId,
            intervalMonths,
            dueDays,
            description,
            startsOn,
            nextOn: startsOn,
            clientRequestId,
            requestHash,
            ...money,
          },
        });
        if (startsOn <= today()) row = await this.generate(tx, row);
        return present(row);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const match = await replay();
        if (match) return match;
      }
      throw error;
    }
  }

  async stop(id: string, stopReason: string, stoppedBy: string) {
    return this.db.$transaction(async (tx) => {
      const row = await this.lock(tx, id);
      if (row.stoppedAt) throw AppException.conflict('RECURRENCE_STOPPED', 'Recurrencia ya detenida.');
      return present(
        await tx.recurringExpense.update({
          where: { id },
          data: { stoppedAt: new Date(), stoppedBy, stopReason },
        }),
      );
    });
  }

  async confirm(id: string, input: Amounts, confirmedBy: string) {
    const money = amounts(input);
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM expense_occurrences WHERE id=${id}::uuid FOR UPDATE`;
      const row = await tx.expenseOccurrence.findUnique({
        where: { id },
        include: { recurrence: true, expense: true },
      });
      if (!row) throw AppException.notFound();
      if (row.expense) {
        const e = row.expense;
        if (
          row.confirmedBy === confirmedBy &&
          e.netAmount.eq(money.netAmount) &&
          e.taxAmount.eq(money.taxAmount) &&
          e.nonRecoverableTax.eq(money.nonRecoverableTax)
        )
          return { id, generalExpenseId: e.id };
        throw AppException.conflict('PERIOD_GENERATED', 'El periodo ya tiene gasto.');
      }
      const generalExpenseId = await this.issue(tx, row.recurrence, row.scheduledOn, input, confirmedBy);
      await tx.expenseOccurrence.update({
        where: { id },
        data: { generalExpenseId, confirmedAt: new Date(), confirmedBy },
      });
      return { id, generalExpenseId };
    });
  }

  async list({ page = DEFAULT_PAGE, limit = DEFAULT_LIMIT }: PaginationQueryDto) {
    const [rows, total] = await this.db.$transaction(
      [
        this.db.recurringExpense.findMany({
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        }),
        this.db.recurringExpense.count(),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items: rows.map(present), total, page, limit };
  }

  async occurrences({
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
    recurringExpenseId,
    status,
  }: OccurrenceQuery) {
    const where: Prisma.ExpenseOccurrenceWhereInput = {
      recurringExpenseId,
      generalExpenseId: status === 'WAITING' ? null : undefined,
      expense:
        status === 'GENERATED'
          ? { voidedAt: null }
          : status === 'VOID'
            ? { voidedAt: { not: null } }
            : undefined,
    };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.expenseOccurrence.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ scheduledOn: 'desc' }, { id: 'asc' }],
          include: {
            recurrence: { select: { description: true, dueDays: true } },
            expense: { select: { voidedAt: true } },
          },
        }),
        this.db.expenseOccurrence.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map(({ recurrence, expense, scheduledOn, ...fields }) => ({
        ...fields,
        description: recurrence.description,
        scheduledOn: day(scheduledOn),
        dueDate: due(scheduledOn, recurrence.dueDays),
        status: !expense ? 'WAITING' : expense.voidedAt ? 'VOID' : 'GENERATED',
      })),
      total,
      page,
      limit,
    };
  }
}
