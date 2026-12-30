import { createHash, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';
import { checkPosition } from '../treasury-accounts/movements.service';

type Tx = Prisma.TransactionClient;

export async function recordReceipt(tx: Tx, accountId: string | undefined, date: string,
  amount: Prisma.Decimal, actorId: string, paymentId: string) {
  if (!accountId) {
    // Serialize legacy writes with creation of the first cutover row.
    await tx.$executeRaw`LOCK TABLE treasury_cutover IN SHARE MODE`;
    const cut = await tx.treasuryCutover.findUnique({ where: { id: 1 } });
    if (!cut) return null;
    throw AppException.badRequest('PAYMENT_ACCOUNT_REQUIRED', 'Selecciona el banco o caja del cobro.');
  }
  return postLine(tx, accountId, date, amount, actorId, 'Cobro ' + paymentId);
}

export async function reverseReceipt(tx: Tx, operationId: string, date: string, actorId: string, reason: string) {
  const line = await tx.treasuryMovement.findFirstOrThrow({ where: { operationId } });
  return postLine(tx, line.accountId, date, line.amount.negated(), actorId, reason, operationId);
}

async function postLine(tx: Tx, accountId: string, date: string, amount: Prisma.Decimal,
  actorId: string, reason: string, reversalOfId?: string) {
  await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id = ${accountId}::uuid FOR UPDATE`;
  const account = await tx.treasuryAccount.findUnique({ where: { id: accountId }, include: { opening: true } });
  if (!account || !['BANK', 'CASH'].includes(account.type) || account.archivedAt || !account.opening) {
    throw AppException.conflict('PAYMENT_ACCOUNT_INVALID', 'Se requiere un banco o caja activo con apertura.');
  }
  const occurredOn = new Date(date + 'T00:00:00Z');
  if (occurredOn < account.opening.occurredOn) {
    throw AppException.conflict('PAYMENT_BEFORE_OPENING', 'El cobro es anterior al corte.');
  }
  await checkPosition(tx, account, date, amount);
  const payload = [accountId, date, amount.toFixed(2), actorId, reason, reversalOfId];
  const op = await tx.treasuryOperation.create({
    data: {
      occurredOn, actorId, reason, reversalOfId, clientRequestId: randomUUID(),
      requestHash: 'v1:' + createHash('sha256').update(JSON.stringify(payload)).digest('hex'),
      movements: { create: { accountId, amount } },
    },
  });
  return op.id;
}
