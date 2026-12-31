import { newSaleVat } from '../vat/allocation';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { recordReceipt, reverseReceipt } from './payment-treasury';
import { createHash, randomUUID } from 'node:crypto';
import { financialStatusOf } from '../common/financial';
import { AppException } from '../common/errors';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePaymentDto, PaymentDto } from './dto/payment.dto';

/** Zona horaria operativa (env TZ); define "hoy" para rechazar fechas futuras (ADR-07). */
const OPERATIVE_TZ = 'America/Merida';

/** Estados de proyecto que admiten nuevos cobros: posteriores a activar y no terminales (ADR-07). */
const PAYABLE_STATUSES = ['ACTIVE', 'ON_HOLD', 'DELIVERED'] as const;

type Tx = Prisma.TransactionClient;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Hash normalizado del payload incluyendo el padre (ADR-06:76). */
function requestHashOf(projectId: string, dto: CreatePaymentDto): string {
  const normalized = [
    projectId,
    new Prisma.Decimal(dto.amount).toFixed(2),
    dto.paidOn.slice(0, 10),
    dto.method,
    dto.reference?.trim() ?? '',
    dto.notes?.trim() ?? '',
  ];
  return dto.treasuryAccountId
    ? sha256(JSON.stringify(['v2', ...normalized, dto.treasuryAccountId.toLowerCase()]))
    : sha256(normalized.join('|'));
}

function todayOperative(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: OPERATIVE_TZ }).format(new Date());
}

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  toDto(payment: Prisma.PaymentGetPayload<{}>): PaymentDto {
    return {
      id: payment.id,
      treasuryOperationId: payment.treasuryOperationId,
      projectId: payment.projectId,
      amount: payment.amount.toFixed(2),
      paidOn: payment.paidOn,
      method: payment.method,
      reference: payment.reference,
      notes: payment.notes,
      clientRequestId: payment.clientRequestId,
      createdBy: payment.createdBy,
      createdAt: payment.createdAt,
      voidedAt: payment.voidedAt,
      voidedBy: payment.voidedBy,
      voidReason: payment.voidReason,
    };
  }

  /** Cobrado vigente de un proyecto (pagos no anulados). */
  async collectedFor(projectId: string, tx: Tx = this.prisma): Promise<Prisma.Decimal> {
    const aggregate = await tx.payment.aggregate({
      where: { projectId, voidedAt: null },
      _sum: { amount: true },
    });
    return aggregate._sum.amount ?? new Prisma.Decimal(0);
  }

  /** Cobrado vigente de varios proyectos en una consulta (sin N+1). */
  async collectedByProjectIds(projectIds: string[]): Promise<Map<string, Prisma.Decimal>> {
    const result = new Map<string, Prisma.Decimal>();
    if (projectIds.length === 0) {
      return result;
    }
    const groups = await this.prisma.payment.groupBy({
      by: ['projectId'],
      where: { projectId: { in: projectIds }, voidedAt: null },
      _sum: { amount: true },
    });
    for (const group of groups) {
      result.set(group.projectId, group._sum.amount ?? new Prisma.Decimal(0));
    }
    return result;
  }

  /**
   * Registra un cobro dentro de la transaccion con el proyecto bloqueado:
   * idempotencia, total contratado, cobrado vigente y saldo disponible (ADR-06/07).
   * Devuelve el pago y si la solicitud fue un replay idempotente.
   */
  async create(
    projectId: string,
    dto: CreatePaymentDto,
    actorId: string,
  ): Promise<{ payment: PaymentDto; replayed: boolean }> {
    const amount = new Prisma.Decimal(dto.amount);
    if (amount.comparedTo(0) <= 0) {
      throw AppException.badRequest('PAYMENT_AMOUNT_INVALID', 'El importe debe ser estrictamente positivo');
    }
    if (dto.paidOn.slice(0, 10) > todayOperative()) {
      throw AppException.badRequest('PAYMENT_DATE_IN_FUTURE', 'La fecha del cobro no puede ser futura');
    }
    return this.prisma.$transaction(async (tx) => {
      // Bloquear la fila del proyecto antes de leer totales (ADR-04/07); coordina
      // cobros concurrentes, anulaciones y cambios de precio contratado.
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      const hash = requestHashOf(projectId, dto);
      const existing = await this.resolveReplay(tx, dto.clientRequestId, hash);
      if (existing) {
        return { payment: this.toDto(existing), replayed: true };
      }

      if (!PAYABLE_STATUSES.includes(locked[0].status as (typeof PAYABLE_STATUSES)[number])) {
        throw AppException.conflict(
          'PROJECT_NOT_PAYABLE',
          `No se pueden registrar cobros en un proyecto ${locked[0].status}`,
        );
      }

      const project = await tx.project.findUniqueOrThrow({
        where: { id: projectId },
        select: { saleAmount: true, saleTax: true },
      });
      const total = project.saleAmount.add(project.saleTax);
      const collected = await this.collectedFor(projectId, tx);
      const receivable = total.minus(collected);
      if (amount.comparedTo(receivable) > 0) {
        throw AppException.conflict(
          'PAYMENT_EXCEEDS_BALANCE',
          'El importe excede el saldo pendiente de cobrar',
          { receivable: receivable.toFixed(2) },
        );
      }

      const vatAmount = await newSaleVat(tx, projectId, amount, project.saleAmount, project.saleTax);
      const id = randomUUID();
      const treasuryOperationId = await recordReceipt(tx, dto.treasuryAccountId, dto.paidOn, amount, actorId, id);
      const created = await tx.payment.create({
        data: {
          id,
          treasuryOperationId,
          projectId,
          amount,
          paidOn: new Date(`${dto.paidOn}T00:00:00.000Z`),
          method: dto.method,
          reference: dto.reference?.trim() || null,
          notes: dto.notes?.trim() || null,
          clientRequestId: dto.clientRequestId,
          requestHash: hash,
          createdBy: actorId,
          vatAllocation: { create: { vatAmount, actorId, reason: "Asignación al registrar cobro" } },
        },
      });
      return { payment: this.toDto(created), replayed: false };
    }).catch(async (error) => {
      // PostgreSQL aborts a transaction on unique violations. Resolve outside it.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const winner = await this.resolveReplay(this.prisma, dto.clientRequestId, requestHashOf(projectId, dto));
        if (winner) return { payment: this.toDto(winner), replayed: true };
      }
      throw error;
    });
  }

  /**
   * Anula un cobro con motivo, actor y fecha; conserva el movimiento original
   * y su importe intacto (ADR-06/07). Repeticion devuelve 409 sin efectos.
   */
  async void(id: string, reason: string, actorId: string): Promise<PaymentDto> {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id },
        select: { id: true, projectId: true, voidedAt: true },
      });
      if (!payment) {
        throw AppException.notFound('PAYMENT_NOT_FOUND', 'Cobro no encontrado');
      }
      // No anular en CLOSED sin reabrir (ADR-07); CANCELLED solo corrige registro, conserva historial.
      // Bloquear el proyecto serializa la anulacion con el cierre (mismo bloqueo que cobros y gastos).
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${payment.projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (locked[0].status === 'CLOSED') {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede anular cobros de un proyecto cerrado');
      }
      const current = await tx.payment.findUniqueOrThrow({ where: { id } });
      if (current.voidedAt) {
        throw AppException.conflict('PAYMENT_ALREADY_VOIDED', 'El cobro ya esta anulado');
      }
      reason = reason.trim();
      if (!reason) throw AppException.badRequest('VOID_REASON_REQUIRED', 'Indica el motivo.');
      if (current.treasuryOperationId) {
        await reverseReceipt(tx, current.treasuryOperationId, todayOperative(), actorId, reason);
      }
      const updated = await tx.payment.update({
        where: { id },
        data: { voidedAt: new Date(), voidedBy: actorId, voidReason: reason },
      });
      return this.toDto(updated);
    });
  }

  /** Listado con filtros de fecha operativa y vigencia (ADR-06:72). */
  async list(
    projectId: string,
    filters: { from?: string; to?: string; voided?: string },
    page: number,
    limit: number,
  ): Promise<{ items: PaymentDto[]; page: number; limit: number; total: number }> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
    const where: Prisma.PaymentWhereInput = {
      projectId,
      ...(filters.from !== undefined || filters.to !== undefined
        ? {
            paidOn: {
              ...(filters.from !== undefined ? { gte: new Date(`${filters.from}T00:00:00.000Z`) } : {}),
              ...(filters.to !== undefined ? { lte: new Date(`${filters.to}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
      ...(filters.voided === 'true' ? { voidedAt: { not: null } } : {}),
      ...(filters.voided === 'false' ? { voidedAt: null } : {}),
    };
    const [total, payments] = await Promise.all([
      this.prisma.payment.count({ where }),
      this.prisma.payment.findMany({
        where,
        orderBy: [{ paidOn: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return { items: payments.map((p) => this.toDto(p)), page, limit, total };
  }

  /** Resuelve replay de idempotencia: misma clave y hash devuelve el registro existente. */
  private async resolveReplay(
    tx: Tx,
    clientRequestId: string,
    hash: string,
  ): Promise<Prisma.PaymentGetPayload<{}> | null> {
    const existing = await tx.payment.findUnique({ where: { clientRequestId } });
    if (!existing) {
      return null;
    }
    if (existing.requestHash !== hash) {
      throw AppException.conflict(
        'IDEMPOTENCY_KEY_CONFLICT',
        'La clave de idempotencia ya fue usada con contenido diferente',
      );
    }
    // Replay de un cobro anulado devuelve el registro existente; no lo reactiva ni duplica.
    return existing;
  }
}
