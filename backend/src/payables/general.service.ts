import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../documents/storage.service';
import { ApplyPayment } from './payables.dto';
import { lockGeneral, payableInclude, PayablesService, view } from './payables.service';
import { GeneralInput, GeneralQuery } from './general.dto';

const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
const include = {
  payable: { include: payableInclude },
  receipts: {
    where: { status: 'READY' },
    select: {
      id: true,
      paymentApplicationId: true,
      originalName: true,
      sizeBytes: true,
      contentType: true,
      createdBy: true,
      createdAt: true,
    },
  },
};
function present(row: Prisma.GeneralExpenseGetPayload<{ include: typeof include }>) {
  const { requestHash, clientRequestId, payable, ...fields } = row;
  return {
    ...fields,
    incurredOn: row.incurredOn.toISOString().slice(0, 10),
    netAmount: row.netAmount.toFixed(2),
    taxAmount: row.taxAmount.toFixed(2),
    nonRecoverableTax: row.nonRecoverableTax.toFixed(2),
    operatingCost: row.netAmount.add(row.nonRecoverableTax).toFixed(2),
    payable: row.voidedAt ? null : view(payable!),
  };
}

@Injectable()
export class GeneralService {
  constructor(
    private db: PrismaService,
    private payments: PayablesService,
    private storage: StorageService,
  ) {}

  async get(id: string, tx: Prisma.TransactionClient = this.db) {
    const row = await tx.generalExpense.findUnique({ where: { id }, include });
    if (!row) throw AppException.notFound();
    return present(row);
  }

  async list({ page = DEFAULT_PAGE, limit = DEFAULT_LIMIT, from, to }: GeneralQuery) {
    if (from && to && from > to) throw AppException.badRequest('INVALID_RANGE', 'Periodo inválido.');
    const where = {
      voidedAt: null,
      incurredOn: { gte: from ? new Date(from) : undefined, lte: to ? new Date(to) : undefined },
    };
    const [rows, total] = await this.db.$transaction(
      [
        this.db.generalExpense.findMany({
          where,
          include,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: [{ incurredOn: 'desc' }, { id: 'asc' }],
        }),
        this.db.generalExpense.count({ where }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return { items: rows.map(present), total, page, limit };
  }

  async create(dto: GeneralInput, createdBy: string, parent?: Prisma.TransactionClient) {
    const { clientRequestId, categoryId, supplierId, paidOn, treasuryAccountId, incurredOn } = dto;
    const description = dto.description.trim();
    const reference = dto.reference?.trim() || null;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
    const money = (s: string) => new Prisma.Decimal(s);
    const netAmount = money(dto.netAmount),
      taxAmount = money(dto.taxAmount);
    const nonRecoverableTax = money(dto.nonRecoverableTax ?? '0');
    const total = netAmount.add(taxAmount);
    const payment = dto.initialPayment ? money(dto.initialPayment) : paidOn ? total : null;
    const due = dto.dueDate ?? paidOn;
    if (
      !description ||
      !netAmount.gt(0) ||
      total.gte('1000000000000') ||
      nonRecoverableTax.gt(taxAmount) ||
      incurredOn > today ||
      !due ||
      due < incurredOn ||
      (paidOn && (paidOn < incurredOn || paidOn > today)) ||
      Boolean(paidOn) !== Boolean(treasuryAccountId) ||
      (payment && (!paidOn || !payment.gt(0) || payment.gt(total) || (payment.lt(total) && !dto.dueDate)))
    ) {
      throw AppException.badRequest(
        'GENERAL_INVALID',
        'Revisa concepto, importes, fechas, vencimiento y cuenta de pago.',
      );
    }
    const requestHash = digest(
      JSON.stringify([
        createdBy,
        categoryId,
        supplierId,
        description,
        reference,
        incurredOn,
        netAmount,
        taxAmount,
        nonRecoverableTax,
        due,
        paidOn,
        treasuryAccountId,
        payment,
        ...(dto.receiptType ? [dto.receiptType] : []),
      ]),
    );
    const replay = async () => {
      const row = await this.db.generalExpense.findUnique({ where: { clientRequestId }, include });
      if (!row) return null;
      if (requestHash !== row.requestHash)
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Solicitud diferente.');
      return present(row);
    };
    const insert = async (tx: Prisma.TransactionClient) => {
      if (
        !(await tx.expenseCategory.count({ where: { id: categoryId, active: true } })) ||
        (supplierId && !(await tx.supplier.count({ where: { id: supplierId, archivedAt: null } })))
      ) {
        throw AppException.badRequest('GENERAL_CATALOG', 'Categoría o proveedor no disponible.');
      }
      const row = await tx.generalExpense.create({
        data: {
          categoryId,
          supplierId,
          description,
          receiptType: dto.receiptType,
          reference,
          incurredOn: new Date(incurredOn),
          netAmount,
          taxAmount,
          nonRecoverableTax,
          clientRequestId,
          requestHash,
          createdBy,
        },
      });
      const payable = await tx.payable.create({
        data: { generalExpenseId: row.id, dueDate: new Date(due), createdBy },
      });
      if (payment)
        await this.payments.post(
          payable.id,
          Object.assign(new ApplyPayment(), {
            clientRequestId,
            accountId: treasuryAccountId,
            amount: payment.toFixed(2),
            occurredOn: paidOn,
            reason: 'Pago inicial de gasto general',
          }),
          createdBy,
          undefined,
          tx,
        );
      return this.get(row.id, tx);
    };
    // Recurrences already hold their own row lock and enforce uniqueness per period.
    if (parent) return insert(parent);
    const previous = await replay();
    if (previous) return previous;
    try {
      return await this.db.$transaction(insert);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const match = await replay();
        if (match) return match;
        throw AppException.conflict('IDEMPOTENCY_KEY_CONFLICT', 'Clave de operación ocupada.');
      }
      throw error;
    }
  }

  async cancel(id: string, voidReason: string, voidedBy: string) {
    return this.db.$transaction(async (tx) => {
      await lockGeneral(tx, id);
      if (
        await tx.paymentApplication.count({
          where: { payable: { generalExpenseId: id }, operation: { reversal: null } },
        })
      ) {
        throw AppException.conflict('GENERAL_PAID', 'Revierte primero los abonos vigentes.');
      }
      return present(
        await tx.generalExpense.update({
          where: { id },
          data: { voidReason, voidedBy, voidedAt: new Date() },
          include,
        }),
      );
    });
  }

  async upload(
    generalExpenseId: string,
    file: Express.Multer.File,
    createdBy: string,
    paymentApplicationId?: string,
  ) {
    if (!file) throw AppException.badRequest('FILE_REQUIRED', 'Falta el comprobante.');
    this.storage.assertReachable();
    const { buffer, ext, contentType, sizeBytes } = this.storage.validateFile(file, !paymentApplicationId);
    const id = randomUUID(),
      objectKey = 'general-expenses/' + generalExpenseId + '/' + id + '.' + ext;
    await this.db.$transaction(async (tx) => {
      await lockGeneral(tx, generalExpenseId);
      if (
        paymentApplicationId &&
        !(await tx.paymentApplication.findFirst({
          where: { id: paymentApplicationId, payable: { generalExpenseId }, operation: { reversal: null } },
          select: { id: true },
        }))
      )
        throw AppException.notFound();
      await tx.generalReceipt.create({
        data: {
          id,
          generalExpenseId,
          createdBy,
          paymentApplicationId,
          objectKey,
          contentType,
          sizeBytes,
          originalName: file.originalname.slice(0, 255),
          sha256: digest(buffer),
          status: 'PENDING',
        },
      });
    });
    try {
      await this.storage.put(objectKey, buffer, contentType);
      await this.db.generalReceipt.update({ where: { id, status: 'PENDING' }, data: { status: 'READY' } });
      return { id };
    } catch (error) {
      const failed = await this.db.generalReceipt.updateMany({
        where: { id, status: 'PENDING' },
        data: { status: 'FAILED' },
      });
      if (failed.count) await this.storage.remove(objectKey);
      throw error;
    }
  }

  async download(generalExpenseId: string, id: string) {
    const row = await this.db.generalReceipt.findFirst({ where: { id, generalExpenseId, status: 'READY' } });
    if (!row) throw AppException.notFound();
    this.storage.assertReachable();
    const { buffer } = await this.storage.get(row.objectKey);
    if (buffer.length !== row.sizeBytes || digest(buffer) !== row.sha256)
      throw AppException.conflict('RECEIPT_MISMATCH', 'Comprobante inconsistente.');
    return { buffer, type: row.contentType };
  }
}
