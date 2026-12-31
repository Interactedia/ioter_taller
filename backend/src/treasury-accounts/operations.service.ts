import { Injectable } from '@nestjs/common';
import { Prisma, TreasuryOperation, TreasuryMovement } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { checkPosition } from './movements.service';
import { ReverseInput, TransferInput } from './operations.dto';

function view(op: TreasuryOperation & { movements: TreasuryMovement[] }) {
  return {
    id: op.id, actorId: op.actorId, reason: op.reason, reversalOfId: op.reversalOfId,
    occurredOn: op.occurredOn.toISOString().slice(0, 10),
    lines: op.movements.map(m => ({ accountId: m.accountId, amount: m.amount.toFixed(2) })),
  };
}

const include = { movements: { orderBy: { accountId: 'asc' as const } } };
const conflict = () => AppException.conflict('REVERSAL_INVALID', 'Operación no reversible o ya revertida.');

@Injectable()
export class OperationsService {
  constructor(private readonly prisma: PrismaService) {}

  async execute(input: TransferInput | ReverseInput, actorId: string, reversalOfId?: string) {
    const { clientRequestId, reason } = input;
    const occurredOn = new Date(input.occurredOn + 'T00:00:00Z');
    if (input.occurredOn > new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date())) {
      throw AppException.badRequest('FUTURE_DATE', 'Fecha futura.');
    }
    const transfer = input instanceof TransferInput ? input : undefined;
    const amount = transfer && new Prisma.Decimal(transfer.amount);
    const source = transfer?.sourceId.toLowerCase();
    const destination = transfer?.destinationId.toLowerCase();
    if (!reversalOfId && (!amount?.gt(0) || source === destination)) {
      throw AppException.badRequest('TRANSFER_INVALID', 'Usa dos cuentas distintas y un importe positivo.');
    }
    const payload = [actorId, reversalOfId, source, destination, amount?.toFixed(2), input.occurredOn, reason];
    const requestHash = 'v1:' + createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    const replay = async (tx: Prisma.TransactionClient) => {
      const prior = await tx.treasuryOperation.findUnique({ where: { clientRequestId }, include });
      if (prior && prior.requestHash !== requestHash) {
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'La solicitud ya tiene otro contenido.');
      }
      return prior ? view(prior) : null;
    };

    try {
      return await this.prisma.$transaction(async tx => {
        const original = reversalOfId ? await tx.treasuryOperation.findUnique({
          where: { id: reversalOfId }, include,
        }) : null;
        if (reversalOfId && !original) throw AppException.notFound();
        if (original?.payrollId) throw AppException.notFound();
        if (original && await tx.shareholderEntry.findUnique({ where: { operationId: original.id } })) throw AppException.notFound();
        if (original && await tx.paymentApplication.findUnique({ where: { operationId: original.id } })) {
          throw AppException.conflict("USE_PAYABLE_REVERSAL", "Revierte el abono desde cuentas por pagar.");
        }
        if (original && await tx.payment.findUnique({ where: { treasuryOperationId: original.id }, select: { id: true } })) {
          throw AppException.conflict("USE_PAYMENT_VOID", "Anula el cobro desde el proyecto.");
        }
        if (original && (original.openingAccountId || original.reversalOfId || occurredOn < original.occurredOn)) {
          throw conflict();
        }
        const lines = original
          ? original.movements.map(m => ({ accountId: m.accountId, amount: m.amount.negated() }))
          : [{ accountId: source!, amount: amount!.negated() }, { accountId: destination!, amount: amount! }];
        if (!lines.length) throw conflict();
        // All writers serialize on the same account rows. Lock in canonical UUID order.
        for (const id of lines.map(l => l.accountId).sort()) {
          await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id = ${id}::uuid FOR UPDATE`;
        }
        if (original && await tx.vatSettlement.findUnique({ where: { operationId: original.id } }))
          throw AppException.conflict('USE_VAT_REVERSAL', 'Revierte el pago de IVA en su módulo.');
        const prior = await replay(tx);
        if (prior) return prior;
        if (reversalOfId && await tx.treasuryOperation.findUnique({ where: { reversalOfId } })) throw conflict();
        for (const line of lines) {
          const account = await tx.treasuryAccount.findUnique({
            where: { id: line.accountId }, include: { opening: true },
          });
          if (!account) throw AppException.notFound();
          if (account.archivedAt || !account.opening || occurredOn < account.opening.occurredOn) {
            throw AppException.conflict('ACCOUNT_STATE_INVALID', 'Cuenta archivada o sin apertura vigente.');
          }
          await checkPosition(tx, account, input.occurredOn, line.amount);
        }
        return view(await tx.treasuryOperation.create({
          data: { actorId, clientRequestId, requestHash, occurredOn, reason, reversalOfId, movements: { create: lines } },
          include,
        }));
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const prior = await replay(this.prisma);
        if (prior) return prior;
        throw conflict();
      }
      throw error;
    }
  }
}

