import { Injectable } from '@nestjs/common';
import { Prisma, TreasuryAccount, TreasuryOperation } from '@prisma/client';
import { createHash } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { MovementInput } from './movements.dto';

const day = (date: Date) => date.toISOString().slice(0, 10);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' });

function view(op: TreasuryOperation & { movements: { accountId: string; amount: Prisma.Decimal }[] }) {
  return {
    id: op.id, reversalOfId: op.reversalOfId, accountId: op.openingAccountId ?? op.movements[0].accountId,
    actorId: op.actorId, opening: op.openingAccountId !== null,
    reason: op.reason, occurredOn: day(op.occurredOn), createdAt: op.createdAt.toISOString(),
    amount: op.movements[0]?.amount.toFixed(2) ?? '0.00',
  };
}

export async function checkPosition(tx: Prisma.TransactionClient, account: TreasuryAccount, date: string, amount: Prisma.Decimal) {
  const accountId = account.id;
  // Check every affected end-of-day position, including dates after a backdated entry.
  const [bounds] = await tx.$queryRaw<{ low: Prisma.Decimal; high: Prisma.Decimal }[]>`
    WITH entries AS (
      SELECT o.occurred_on AS d, m.amount AS delta FROM treasury_movements m
      JOIN treasury_operations o ON o.id = m.operation_id WHERE m.account_id = ${accountId}::uuid
      UNION ALL SELECT ${date}::date, ${amount}::numeric
    ), positions AS (
      SELECT d, SUM(SUM(delta)) OVER (ORDER BY d) AS balance FROM entries GROUP BY d
    ) SELECT MIN(balance) AS low, MAX(balance) AS high FROM positions WHERE d >= ${date}::date`;
  const credit = account.creditLimit;
  if (credit ? bounds.low.lt(credit.negated()) || (account.type === 'CREDIT_LINE' && bounds.high.gt(0)) : bounds.low.lt(0)) {
    throw AppException.conflict('ACCOUNT_LIMIT_EXCEEDED', 'El movimiento excede el saldo o límite permitido.');
  }
}

@Injectable()
export class MovementsService {
  constructor(private readonly prisma: PrismaService) {}

  async history(accountId: string, { page = DEFAULT_PAGE, limit = DEFAULT_LIMIT }: PaginationQueryDto, showPrivate = false, showPayroll = false) {
    const where = { payrollId: showPayroll ? undefined : null, shareholderEntry: showPrivate ? undefined : null, OR: [{ openingAccountId: accountId }, { movements: { some: { accountId } } }] };
    const [account, totals, rows, total] = await this.prisma.$transaction([
      this.prisma.treasuryAccount.findUnique({ where: { id: accountId }, include: { opening: true } }),
      this.prisma.treasuryMovement.aggregate({ where: { accountId }, _sum: { amount: true } }),
      this.prisma.treasuryOperation.findMany({
        where, include: { movements: { where: { accountId } } },
        orderBy: [{ occurredOn: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        take: limit, skip: (page - 1) * limit,
      }),
      this.prisma.treasuryOperation.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (!account) throw AppException.notFound();
    return {
      balance: account.opening ? totals._sum.amount?.toFixed(2) ?? '0.00' : null,
      openingDate: account.opening ? day(account.opening.occurredOn) : null,
      items: rows.map(view), page, limit, total,
    };
  }

  async post(id: string, dto: MovementInput, actorId: string, opening: boolean) {
    const accountId = id.toLowerCase();
    const amount = new Prisma.Decimal(dto.amount);
    const { clientRequestId, reason } = dto;
    const occurredOn = new Date(dto.occurredOn + 'T00:00:00Z');
    if (dto.occurredOn > today.format(new Date()) || (!opening && amount.isZero())) {
      throw AppException.badRequest('INVALID_MOVEMENT', 'Fecha futura o movimiento sin importe.');
    }
    const payload = [accountId, actorId, opening, dto.occurredOn, amount.toFixed(2), reason];
    const requestHash = 'v1:' + createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const replay = async (tx: Prisma.TransactionClient) => {
      const prior = await tx.treasuryOperation.findUnique({ where: { clientRequestId }, include: { movements: true } });
      if (prior && prior.requestHash !== requestHash) {
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'La solicitud ya tiene otro contenido.');
      }
      return prior ? view(prior) : null;
    };

    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id = ${accountId}::uuid FOR UPDATE`;
        const previous = await replay(tx);
        if (previous) return previous;
        const account = await tx.treasuryAccount.findUnique({ where: { id: accountId }, include: { opening: true } });
        if (!account) throw AppException.notFound();
        if (account.archivedAt || opening === Boolean(account.opening)) {
          throw AppException.conflict('ACCOUNT_STATE_INVALID', 'Verifica el estado de la cuenta y su apertura.');
        }
        if (opening) {
          await tx.$executeRaw`INSERT INTO treasury_cutover (id, starts_on, actor_id)
            VALUES (1, ${dto.occurredOn}::date, ${actorId}::uuid) ON CONFLICT (id) DO NOTHING`;
        }
        const cut = await tx.treasuryCutover.findUniqueOrThrow({ where: { id: 1 } });
        if (occurredOn < cut.startsOn || (opening && dto.occurredOn !== day(cut.startsOn))) {
          throw AppException.conflict('CUTOVER_DATE_INVALID', 'Fecha incompatible con el corte de tesorería.');
        }

        await checkPosition(tx, account, dto.occurredOn, amount);
        return view(await tx.treasuryOperation.create({
          data: {
            clientRequestId, requestHash, occurredOn, actorId, reason,
            openingAccountId: opening ? accountId : null,
            movements: amount.isZero() ? undefined : { create: { accountId, amount } },
          },
          include: { movements: true },
        }));
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const previous = await replay(this.prisma);
        if (previous) return previous;
      }
      throw error;
    }
  }
}

