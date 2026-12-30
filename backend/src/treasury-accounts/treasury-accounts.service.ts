import { Injectable } from '@nestjs/common';
import { Prisma, TreasuryAccount, TreasuryAccountType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE } from '../common/pagination';
import { AccountListDto, CreateAccountDto, TreasuryQueryDto, UpdateAccountDto } from './treasury-accounts.dto';

function view(row: TreasuryAccount) {
  return {
    id: row.id, code: row.code, name: row.name, type: row.type, currency: row.currency,
    creditLimit: row.creditLimit?.toFixed(2) ?? null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}

function checkedLimit(type: TreasuryAccountType, value?: string) {
  const credit = type === 'CARD' || type === 'CREDIT_LINE';
  if (credit !== (value !== undefined) || (value !== undefined && !new Prisma.Decimal(value).gt(0))) {
    throw AppException.badRequest('TREASURY_LIMIT_INVALID', 'Solo las tarjetas y líneas de crédito requieren un límite positivo.');
  }
  return value;
}

function requireAccount(row: TreasuryAccount | null) {
  if (!row) throw AppException.notFound('TREASURY_ACCOUNT_NOT_FOUND', 'Cuenta no encontrada.');
  return row;
}

@Injectable()
export class TreasuryAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ archived, page = DEFAULT_PAGE, limit = DEFAULT_LIMIT }: TreasuryQueryDto): Promise<AccountListDto> {
    const where: Prisma.TreasuryAccountWhereInput =
      archived === undefined ? {} : { archivedAt: archived === 'true' ? { not: null } : null };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.treasuryAccount.findMany({ where, orderBy: { code: 'asc' }, skip: (page - 1) * limit, take: limit }),
      this.prisma.treasuryAccount.count({ where }),
    ], { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    return { items: rows.map(view), total, page, limit };
  }

  async get(id: string) {
    return view(requireAccount(await this.prisma.treasuryAccount.findUnique({ where: { id } })));
  }

  async create(dto: CreateAccountDto, actorId: string) {
    const creditLimit = checkedLimit(dto.type, dto.creditLimit);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const account = view(await tx.treasuryAccount.create({
          data: { code: dto.code.toUpperCase(), name: dto.name, type: dto.type, creditLimit },
        }));
        await tx.treasuryAccountEvent.create({
          data: { accountId: account.id, actorId, action: 'CREATE', afterJson: account },
        });
        return account;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw AppException.conflict('TREASURY_CODE_CONFLICT', 'El código de cuenta ya existe.');
      }
      throw error;
    }
  }

  async change(id: string, dto: UpdateAccountDto, actorId: string, reason?: string) {
    const archive = reason !== undefined;
    if (!archive && dto.name === undefined && dto.creditLimit === undefined) {
      throw AppException.badRequest('TREASURY_UPDATE_EMPTY', 'Indica el nombre o el límite.');
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM treasury_accounts WHERE id = ${id}::uuid FOR UPDATE`;
      const row = requireAccount(await tx.treasuryAccount.findUnique({ where: { id } }));
      if (row.archivedAt) throw AppException.conflict('TREASURY_ACCOUNT_ARCHIVED', 'La cuenta está archivada.');
      if (archive || dto.creditLimit !== undefined) {
        const total = await tx.treasuryMovement.aggregate({ where: { accountId: id }, _sum: { amount: true } });
        const balance = total._sum.amount;
        if (balance && (archive ? !balance.isZero() : balance.negated().gt(dto.creditLimit!))) {
          throw AppException.conflict("TREASURY_BALANCE_CONFLICT", "El saldo impide este cambio.");
        }
      }
      const data = archive ? { archivedAt: new Date() } : {
        name: dto.name,
        creditLimit: dto.creditLimit === undefined ? undefined : checkedLimit(row.type, dto.creditLimit),
      };
      const account = view(await tx.treasuryAccount.update({ where: { id }, data }));
      await tx.treasuryAccountEvent.create({
        data: { accountId: id, actorId, action: archive ? 'ARCHIVE' : 'UPDATE', reason, beforeJson: view(row), afterJson: account },
      });
      return account;
    });
  }
}
