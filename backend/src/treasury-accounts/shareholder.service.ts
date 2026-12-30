import { Injectable } from '@nestjs/common';
import { Prisma, ShareholderKind } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../documents/storage.service';
import { PaginationQueryDto } from '../common/pagination';
import { ReverseInput } from './operations.dto';
import { Participation, NewShareholder, ShareMovement } from './shareholder.dto';
import { checkPosition } from './movements.service';
const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const sign: Record<ShareholderKind, number> = {
  CONTRIBUTION: 1,
  WITHDRAWAL: -1,
  BORROW_FROM_PARTNER: 1,
  REPAY_PARTNER: -1,
  LEND_TO_PARTNER: -1,
  COLLECT_PRINCIPAL: 1,
  INTEREST_PAID: -1,
  INTEREST_RECEIVED: 1,
};
const conflict = (code: string, message: string) => AppException.conflict(code, message);
const zero = new Prisma.Decimal(0);
@Injectable()
export class ShareholderService {
  constructor(
    private db: PrismaService,
    private storage: StorageService,
  ) {}
  async change(input: NewShareholder | Participation, actorId: string, id?: string) {
    return this.db.$transaction(async (tx) => {
      // Serialize even the first two registrations, when there are no rows to lock.
      await tx.$executeRaw`LOCK TABLE shareholders IN SHARE ROW EXCLUSIVE MODE`;
      const old = id ? await tx.shareholder.findUnique({ where: { id } }) : null;
      if (id && !old) throw AppException.notFound();
      const total = (await tx.shareholder.aggregate({ _sum: { percentage: true } }))._sum.percentage ?? zero;
      const percentage = new Prisma.Decimal(input.percentage);
      if (
        total
          .minus(old?.percentage ?? 0)
          .plus(percentage)
          .gt(100)
      )
        throw conflict('OWNERSHIP_LIMIT', 'La participación total supera el 100%.');
      const changes = { create: { actorId, previous: old?.percentage, percentage, reason: input.reason } };
      const row =
        input instanceof NewShareholder
          ? await tx.shareholder.create({ data: { name: input.name, percentage, changes } })
          : await tx.shareholder.update({ where: { id }, data: { percentage, changes } });
      return { ...row, percentage: row.percentage.toFixed(2) };
    });
  }
  async list({ limit = 25, page = 1 }: PaginationQueryDto) {
    const [rows, total, sum] = await this.db.$transaction(
      [
        this.db.shareholder.findMany({
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          take: limit,
          skip: (page - 1) * limit,
        }),
        this.db.shareholder.count(),
        this.db.shareholder.aggregate({ _sum: { percentage: true } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map((r) => ({ ...r, percentage: r.percentage.toFixed(2) })),
      page,
      limit,
      total,
      assigned: (sum._sum.percentage ?? zero).toFixed(2),
    };
  }
  async history(shareholderId: string, { limit = 25, page = 1 }: PaginationQueryDto) {
    const where = { shareholderId };
    const [owner, total, rows, sums] = await this.db.$transaction(
      [
        this.db.shareholder.findUnique({ where: { id: shareholderId } }),
        this.db.shareholderEntry.count({ where }),
        this.db.shareholderEntry.findMany({
          where,
          take: limit,
          skip: (page - 1) * limit,
          orderBy: [
            { operation: { occurredOn: 'desc' } },
            { operation: { createdAt: 'desc' } },
            { operationId: 'desc' },
          ],
          include: {
            receipts: { where: { status: 'READY' }, select: { id: true, originalName: true } },
            operation: { include: { movements: true, reversal: { select: { id: true } } } },
          },
        }),
        this.db.$queryRaw<
          { kind: ShareholderKind; amount: Prisma.Decimal }[]
        >`SELECT e.kind,sum(m.amount) AS amount FROM shareholder_entries e JOIN treasury_movements m USING(operation_id) WHERE e.shareholder_id=${shareholderId}::uuid GROUP BY e.kind`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    const sum = (k: ShareholderKind) => sums.find((s) => s.kind === k)?.amount ?? zero;
    return {
      page,
      limit,
      total,
      companyOwes: sum('BORROW_FROM_PARTNER').plus(sum('REPAY_PARTNER')).toFixed(2),
      partnerOwes: sum('LEND_TO_PARTNER').plus(sum('COLLECT_PRINCIPAL')).neg().toFixed(2),
      contributions: sum('CONTRIBUTION').toFixed(2),
      withdrawals: sum('WITHDRAWAL').neg().toFixed(2),
      interestPaid: sum('INTEREST_PAID').neg().toFixed(2),
      interestReceived: sum('INTEREST_RECEIVED').toFixed(2),
      items: rows.map(({ operation: o, kind, receipts }) => ({
        id: o.id,
        kind,
        receipts,
        accountId: o.movements[0].accountId,
        amount: o.movements[0].amount.toFixed(2),
        reason: o.reason,
        actorId: o.actorId,
        occurredOn: o.occurredOn.toISOString().slice(0, 10),
        createdAt: o.createdAt,
        reversalOfId: o.reversalOfId,
        reversedBy: o.reversal?.id,
      })),
    };
  }
  async post(
    shareholderId: string,
    input: ShareMovement | ReverseInput,
    actorId: string,
    reversalOfId?: string,
  ) {
    const { clientRequestId, reason } = input;
    const item = input instanceof ShareMovement ? input : undefined;
    const value = item && new Prisma.Decimal(item.amount);
    if (
      input.occurredOn.startsWith('0000') ||
      input.occurredOn >
        new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date()) ||
      value?.lte(0)
    )
      throw AppException.badRequest('INVALID_ENTRY', 'Fecha o importe inválido.');
    const occurredOn = new Date(input.occurredOn);
    const requestHash =
      's1:' +
      digest(
        JSON.stringify([
          actorId,
          shareholderId,
          reversalOfId,
          item?.kind,
          item?.accountId.toLowerCase(),
          value?.toFixed(2),
          input.occurredOn,
          reason,
        ]),
      );
    try {
      return await this.db.$transaction(async (tx) => {
        const owner = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM shareholders WHERE id=${shareholderId}::uuid FOR UPDATE`;
        if (!owner.length) throw AppException.notFound();
        const prior = await tx.treasuryOperation.findUnique({ where: { clientRequestId } });
        if (prior) {
          if (prior.requestHash !== requestHash)
            throw conflict('IDEMPOTENCY_KEY_CONFLICT', 'La clave ya tiene otro contenido.');
          return { id: prior.id };
        }
        const original = reversalOfId
          ? await tx.shareholderEntry.findFirst({
              where: { shareholderId, operationId: reversalOfId },
              include: { operation: { include: { movements: true, reversal: true } } },
            })
          : null;
        if (reversalOfId && !original) throw AppException.notFound();
        if (
          original &&
          (original.operation.reversalOfId ||
            original.operation.reversal ||
            original.operation.occurredOn > occurredOn)
        )
          throw conflict('REVERSAL_INVALID', 'Reversión inválida.');
        const kind = original?.kind ?? item!.kind;
        const accountId = original?.operation.movements[0].accountId ?? item!.accountId.toLowerCase();
        const amount = original ? original.operation.movements[0].amount.neg() : value!.mul(sign[kind]);
        await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id=${accountId}::uuid FOR UPDATE`;
        const a = await tx.treasuryAccount.findUnique({
          where: { id: accountId },
          include: { opening: true },
        });
        if (
          !a ||
          a.archivedAt ||
          !a.opening ||
          occurredOn < a.opening.occurredOn ||
          !['CASH', 'BANK'].includes(a.type)
        )
          throw conflict('ACCOUNT_INVALID', 'Usa banco o caja con apertura vigente.');
        await checkPosition(tx, a, input.occurredOn, amount);
        const op = await tx.treasuryOperation.create({
          data: {
            actorId,
            clientRequestId,
            requestHash,
            reason,
            occurredOn,
            reversalOfId,
            movements: { create: { accountId, amount } },
            shareholderEntry: { create: { shareholderId, kind } },
          },
          select: { id: true },
        });
        // Both loan directions remain independent, even when a repayment is backdated.
        const [limits] = await tx.$queryRaw<{ low: Prisma.Decimal; high: Prisma.Decimal }[]>`
WITH daily AS (SELECT o.occurred_on,
sum(CASE WHEN e.kind IN ('BORROW_FROM_PARTNER','REPAY_PARTNER') THEN m.amount ELSE 0 END) AS borrowed,
sum(CASE WHEN e.kind IN ('LEND_TO_PARTNER','COLLECT_PRINCIPAL') THEN m.amount ELSE 0 END) AS lent
FROM shareholder_entries e JOIN treasury_operations o ON o.id=e.operation_id JOIN treasury_movements m ON m.operation_id=e.operation_id
WHERE e.shareholder_id=${shareholderId}::uuid GROUP BY o.occurred_on),
balances AS (SELECT sum(borrowed) OVER (ORDER BY occurred_on) AS debt,sum(lent) OVER (ORDER BY occurred_on) AS credit FROM daily)
SELECT min(debt) AS low,max(credit) AS high FROM balances`;
        if (limits.low.lt(0) || limits.high.gt(0))
          throw conflict('PARTNER_OVERPAYMENT', 'La operación excede el capital pendiente en alguna fecha.');
        return op;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw conflict('ENTRY_DUPLICATE', 'Operación duplicada.');
      throw e;
    }
  }
  async upload(operationId: string, file: Express.Multer.File, createdBy: string) {
    if (!(await this.db.shareholderEntry.findUnique({ where: { operationId } })))
      throw AppException.notFound();
    if (!file) throw AppException.badRequest('FILE_REQUIRED', 'Falta el comprobante.');
    this.storage.assertReachable();
    const { buffer, ext, contentType, sizeBytes } = this.storage.validateFile(file);
    const id = randomUUID(),
      objectKey = 'shareholders/' + operationId + '/' + id + '.' + ext;
    await this.db.shareholderReceipt.create({
      data: {
        id,
        operationId,
        createdBy,
        objectKey,
        contentType,
        sizeBytes,
        originalName: file.originalname.slice(0, 255),
        sha256: digest(buffer),
        status: 'PENDING',
      },
    });
    try {
      await this.storage.put(objectKey, buffer, contentType);
      await this.db.shareholderReceipt.update({
        where: { id, status: 'PENDING' },
        data: { status: 'READY' },
      });
      return { id };
    } catch (error) {
      const failed = await this.db.shareholderReceipt.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      if (failed.count) await this.storage.remove(objectKey);
      throw error;
    }
  }

  async download(operationId: string, id: string) {
    const row = await this.db.shareholderReceipt.findFirst({ where: { id, operationId, status: 'READY' } });
    if (!row) throw AppException.notFound();
    this.storage.assertReachable();
    const { buffer } = await this.storage.get(row.objectKey);
    if (buffer.length !== row.sizeBytes || digest(buffer) !== row.sha256)
      throw AppException.conflict('RECEIPT_MISMATCH', 'Comprobante inconsistente.');
    return { buffer, type: row.contentType };
  }
}
