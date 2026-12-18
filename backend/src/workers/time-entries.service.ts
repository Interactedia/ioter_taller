import { Injectable } from '@nestjs/common';
import { Prisma, ProjectStatus, Role } from '@prisma/client';
import { createHash } from 'node:crypto';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import { Permission, roleHasPermission } from '../common/roles';
import {
  CreateTimeEntryDto,
  TimeEntryFinancialDto,
  TimeEntryOperationalDto,
  TimeEntryQueryDto,
  TimeEntryTotalsDto,
  VoidTimeEntryDto,
} from './dto/worker.dto';

/** Zona horaria operativa (env TZ); define "hoy" para rechazar fechas futuras (ADR-07). */
const OPERATIVE_TZ = 'America/Merida';

/** Estados de proyecto que admiten horas (ADR-07: ACTIVE, ON_HOLD, DELIVERED). */
const TIMEABLE_STATUSES = ['ACTIVE', 'ON_HOLD', 'DELIVERED'] as const;

const MAX_DAILY_MINUTES = 1440;

type Tx = Prisma.TransactionClient;
type TimeEntryFull = Prisma.TimeEntryGetPayload<{}>;

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Hash normalizado del payload incluyendo el padre (ADR-06). */
function requestHashOf(projectId: string, dto: CreateTimeEntryDto): string {
  const normalized = [
    projectId,
    dto.workerId,
    dto.workedOn.slice(0, 10),
    String(dto.minutes),
    dto.itemId ?? '',
    dto.stageId ?? '',
    dto.notes?.trim() ?? '',
  ].join('|');
  return sha256(normalized);
}

function todayOperative(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: OPERATIVE_TZ }).format(new Date());
}

function dayOf(value: string): string {
  return value.slice(0, 10);
}

function dayString(value: Date): string {
  return value.toISOString().slice(0, 10);
}

@Injectable()
export class TimeEntriesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Proyeccion operativa; sin tarifa ni costo (ADR-05). */
  toOperationalDto(entry: TimeEntryFull): TimeEntryOperationalDto {
    return {
      id: entry.id,
      projectId: entry.projectId,
      itemId: entry.itemId,
      stageId: entry.stageId,
      workerId: entry.workerId,
      workedOn: entry.workedOn,
      minutes: entry.minutes,
      notes: entry.notes,
      clientRequestId: entry.clientRequestId,
      createdBy: entry.createdBy,
      createdAt: entry.createdAt,
      voidedAt: entry.voidedAt,
      voidedBy: entry.voidedBy,
      voidReason: entry.voidReason,
    };
  }

  /** Proyeccion financiera (ADMIN y FINANCE): agrega snapshot y costo historico (ADR-05). */
  toFinancialDto(entry: TimeEntryFull): TimeEntryFinancialDto {
    return {
      ...this.toOperationalDto(entry),
      hourlyRateSnapshot: entry.hourlyRateSnapshot.toFixed(4),
      laborCost: entry.laborCost.toFixed(2),
    };
  }

  /**
   * Registra horas trabajadas. Tarifa vigente en fecha trabajada (no la actual);
   * costo = round(minutes x rate / 60, 2); limite diario 1440 global por trabajador.
   * Serializa mediante bloqueo proyecto -> trabajador (ADR-04/07).
   */
  async create(
    projectId: string,
    dto: CreateTimeEntryDto,
    actorId: string,
    financial: boolean,
  ): Promise<{ entry: TimeEntryOperationalDto | TimeEntryFinancialDto; replayed: boolean }> {
    const minutes = dto.minutes;
    if (!Number.isInteger(minutes) || minutes < 1) {
      throw AppException.badRequest('TIME_MINUTES_INVALID', 'La duracion debe ser un entero positivo en minutos');
    }
    const workedOn = dayOf(dto.workedOn);
    const today = todayOperative();
    if (workedOn > today) {
      throw AppException.badRequest('TIME_DATE_IN_FUTURE', 'La fecha trabajada no puede ser futura');
    }
    if (minutes > MAX_DAILY_MINUTES) {
      throw AppException.badRequest('TIME_MINUTES_INVALID', 'La duracion excede el limite diario de 1440 minutos');
    }

    return this.prisma.$transaction(async (tx) => {
      // Orden de bloqueo aprobado: proyecto -> trabajador (ADR-07).
      const lockedProject = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${projectId}::uuid FOR UPDATE
      `;
      if (lockedProject.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (!TIMEABLE_STATUSES.includes(lockedProject[0].status as (typeof TIMEABLE_STATUSES)[number])) {
        throw AppException.conflict(
          'PROJECT_NOT_TIMEABLE',
          `No se pueden registrar horas en un proyecto ${lockedProject[0].status}`,
        );
      }

      const lockedWorker = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM workers WHERE id = ${dto.workerId}::uuid FOR UPDATE
      `;
      if (lockedWorker.length === 0) {
        throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
      }

      const hash = requestHashOf(projectId, dto);
      const existing = await this.resolveReplay(tx, dto.clientRequestId, hash);
      if (existing) {
        return {
          entry: financial ? this.toFinancialDto(existing) : this.toOperationalDto(existing),
          replayed: true,
        };
      }

      const worker = await tx.worker.findUnique({
        where: { id: dto.workerId },
        select: { id: true, active: true },
      });
      if (!worker || !worker.active) {
        throw AppException.conflict('WORKER_DEACTIVATED', 'El trabajador esta desactivado o no existe');
      }

      // Validaciones de pertenencia dentro de la transaccion (ADR-04:88).
      if (dto.itemId) {
        const item = await tx.projectItem.findUnique({
          where: { id: dto.itemId },
          select: { id: true, projectId: true, status: true },
        });
        if (!item) {
          throw AppException.notFound('PROJECT_ITEM_NOT_FOUND', 'Partida no encontrada');
        }
        if (item.projectId !== projectId) {
          throw AppException.badRequest(
            'TIME_ITEM_PROJECT_MISMATCH',
            'La partida no pertenece al proyecto indicado',
          );
        }
        if (item.status === 'CANCELLED') {
          throw AppException.conflict('TIME_ITEM_CANCELLED', 'La partida esta cancelada');
        }
      }
      if (dto.stageId) {
        const stage = await tx.projectStage.findUnique({
          where: { id: dto.stageId },
          select: { id: true, itemId: true, status: true },
        });
        if (!stage) {
          throw AppException.notFound('PROJECT_STAGE_NOT_FOUND', 'Etapa no encontrada');
        }
        if (!dto.itemId) {
          throw AppException.badRequest('TIME_STAGE_REQUIRES_ITEM', 'Una etapa implica indicar su partida');
        }
        if (stage.itemId !== dto.itemId) {
          throw AppException.badRequest(
            'TIME_STAGE_ITEM_MISMATCH',
            'La etapa no pertenece a la partida indicada',
          );
        }
        if (stage.status === 'SKIPPED') {
          throw AppException.conflict('TIME_STAGE_SKIPPED', 'La etapa esta omitida');
        }
      }

      // Tarifa vigente en la fecha trabajada: la mas reciente con effective_from <= worked_on.
      const rate = await tx.workerRate.findFirst({
        where: { workerId: dto.workerId, effectiveFrom: { lte: new Date(`${workedOn}T00:00:00.000Z`) } },
        orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }],
        select: { id: true, hourlyRate: true },
      });
      if (!rate) {
        throw AppException.conflict(
          'WORKER_RATE_NOT_APPLICABLE',
          'No existe una tarifa aplicable a la fecha trabajada',
        );
      }

      // Limite diario global por trabajador, dentro de la misma transaccion serializada.
      const rows = await tx.$queryRaw<{ total_minutes: number | null }[]>`
        SELECT SUM(minutes) AS total_minutes
        FROM time_entries
        WHERE worker_id = ${dto.workerId}::uuid
          AND worked_on = ${workedOn}::date
          AND voided_at IS NULL
      `;
      const dayMinutes = Number(rows[0].total_minutes ?? 0);
      if (dayMinutes + minutes > MAX_DAILY_MINUTES) {
        throw AppException.conflict(
          'TIME_DAILY_LIMIT_EXCEEDED',
          `El trabajador alcanzaria ${dayMinutes + minutes} minutos en ${workedOn}; maximo ${MAX_DAILY_MINUTES}`,
        );
      }

      // Costo laboral historico: unica excepcion aprobada de persistir un derivado (ADR-07).
      const laborCost = new Prisma.Decimal(minutes)
        .times(rate.hourlyRate)
        .dividedBy(60)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      const created = await tx.timeEntry
        .create({
          data: {
            projectId,
            itemId: dto.itemId ?? null,
            stageId: dto.stageId ?? null,
            workerId: dto.workerId,
            rateId: rate.id,
            workedOn: new Date(`${workedOn}T00:00:00.000Z`),
            minutes,
            hourlyRateSnapshot: rate.hourlyRate,
            laborCost,
            notes: dto.notes?.trim() || null,
            clientRequestId: dto.clientRequestId,
            requestHash: hash,
            createdBy: actorId,
          },
        })
        .catch(async (error) => {
          // Dos solicitudes con la misma clave: la restriccion UNIQUE resuelve la carrera.
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            const winner = await this.resolveReplay(tx, dto.clientRequestId, hash);
            if (winner) {
              return winner;
            }
          }
          throw error;
        });

      return {
          entry: financial ? this.toFinancialDto(created) : this.toOperationalDto(created),
          replayed: false,
        };
    });
  }

  /**
   * Anula el registro con motivo, actor y fecha; conserva tarifa y costo originales
   * y libera los minutos del limite diario (ADR-07, INT-06).
   */
  async void(id: string, dto: VoidTimeEntryDto, actorId: string): Promise<TimeEntryFinancialDto> {
    const reason = dto.reason.trim();
    if (reason.length === 0) {
      throw AppException.badRequest('TIME_VOID_REASON_REQUIRED', 'El motivo de anulacion es obligatorio');
    }
    return this.prisma.$transaction(async (tx) => {
      const entry = await tx.timeEntry.findUnique({
        where: { id },
        select: { id: true, projectId: true, workerId: true, workedOn: true, voidedAt: true },
      });
      if (!entry) {
        throw AppException.notFound('TIME_ENTRY_NOT_FOUND', 'Registro de tiempo no encontrado');
      }
      // Bloquear el proyecto antes que el trabajador: mismo orden que el registro
      // de horas y que el cierre, para serializar la anulacion con el cierre.
      const locked = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM projects WHERE id = ${entry.projectId}::uuid FOR UPDATE
      `;
      if (locked.length === 0) {
        throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
      }
      if (locked[0].status === 'CLOSED' || locked[0].status === 'CANCELLED') {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se pueden anular horas de un proyecto cerrado o cancelado');
      }
      if (entry.voidedAt) {
        throw AppException.conflict('TIME_ENTRY_ALREADY_VOIDED', 'El registro ya esta anulado');
      }
      // Serializar contra registros concurrentes del mismo trabajador y dia.
      await tx.$queryRaw`
        SELECT id FROM workers WHERE id = ${entry.workerId}::uuid FOR UPDATE
      `;
      const updated = await tx.timeEntry.update({
        where: { id },
        data: { voidedAt: new Date(), voidedBy: actorId, voidReason: reason },
      });
      return this.toFinancialDto(updated);
    });
  }

  /**
   * Listado de horas del proyecto con filtros (ADR-06:72) y totales vigentes en PostgreSQL.
   * La proyeccion financiera es exclusiva de ADMIN y FINANCE (ADR-03/05/06).
   */
  async listByProject(
    projectId: string,
    filters: TimeEntryQueryDto,
    page: number,
    limit: number,
    role: Role,
  ): Promise<{
    items: (TimeEntryOperationalDto | TimeEntryFinancialDto)[];
    page: number;
    limit: number;
    total: number;
    totals: { totalLaborCost?: string; totalMinutes: string; totalHours: string };
  }> {
    const project = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!project) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
    const where = this.buildWhere(projectId, filters);
    const financial = roleHasPermission(role, Permission.WorkerRatesRead);
    const [total, entries, totals] = await Promise.all([
      this.prisma.timeEntry.count({ where }),
      this.prisma.timeEntry.findMany({
        where,
        orderBy: [{ workedOn: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.totalsOf(projectId, financial),
    ]);
    return {
      items: entries.map((e) => (financial ? this.toFinancialDto(e) : this.toOperationalDto(e))),
      page,
      limit,
      total,
      totals,
    };
  }

  /** Listado de horas por trabajador (ADR-06); proyeccion segun rol del solicitante. */
  async listByWorker(
    workerId: string,
    filters: TimeEntryQueryDto,
    page: number,
    limit: number,
    role: Role,
  ): Promise<{
    items: (TimeEntryOperationalDto | TimeEntryFinancialDto)[];
    page: number;
    limit: number;
    total: number;
    totals: { totalLaborCost?: string; totalMinutes: string; totalHours: string };
  }> {
    const worker = await this.prisma.worker.findUnique({ where: { id: workerId }, select: { id: true } });
    if (!worker) {
      throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
    }
    const financial = roleHasPermission(role, Permission.WorkerRatesRead);
    const where = this.buildWhere(undefined, { ...filters, workerId });
    const [total, entries, totals] = await Promise.all([
      this.prisma.timeEntry.count({ where }),
      this.prisma.timeEntry.findMany({
        where,
        orderBy: [{ workedOn: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.totalsByWorker(workerId, financial),
    ]);
    return {
      items: entries.map((e) => (financial ? this.toFinancialDto(e) : this.toOperationalDto(e))),
      page,
      limit,
      total,
      totals,
    };
  }

  /**
   * Totales derivados de las horas vigentes del proyecto; calculados en PostgreSQL
   * y nunca persistidos (ADR-04). El costo laboral solo para roles financieros.
   */
  async totalsOf(projectId: string, financial: boolean): Promise<{ totalLaborCost?: string; totalMinutes: string; totalHours: string }> {
    const rows = await this.prisma.$queryRaw<
      { total_minutes: bigint; total_labor_cost: Prisma.Decimal }[]
    >`
      SELECT
        COALESCE(SUM(minutes), 0) AS total_minutes,
        COALESCE(SUM(labor_cost), 0) AS total_labor_cost
      FROM time_entries
      WHERE project_id = ${projectId}::uuid
        AND voided_at IS NULL
    `;
    return this.totalsDto(rows[0].total_minutes, rows[0].total_labor_cost, financial);
  }

  /** Agregacion autorizada por trabajador (ADR-04/06): minutos, horas y costo vigentes. */
  async totalsByWorker(workerId: string, financial: boolean): Promise<{ totalLaborCost?: string; totalMinutes: string; totalHours: string }> {
    const rows = await this.prisma.$queryRaw<
      { total_minutes: bigint; total_labor_cost: Prisma.Decimal }[]
    >`
      SELECT
        COALESCE(SUM(minutes), 0) AS total_minutes,
        COALESCE(SUM(labor_cost), 0) AS total_labor_cost
      FROM time_entries
      WHERE worker_id = ${workerId}::uuid
        AND voided_at IS NULL
    `;
    return this.totalsDto(rows[0].total_minutes, rows[0].total_labor_cost, financial);
  }

  /** Agregacion por partida (ADR-04). */
  async totalsByItem(itemId: string): Promise<{ totalLaborCost?: string; totalMinutes: string; totalHours: string }> {
    const rows = await this.prisma.$queryRaw<
      { total_minutes: bigint; total_labor_cost: Prisma.Decimal }[]
    >`
      SELECT
        COALESCE(SUM(minutes), 0) AS total_minutes,
        COALESCE(SUM(labor_cost), 0) AS total_labor_cost
      FROM time_entries
      WHERE item_id = ${itemId}::uuid
        AND voided_at IS NULL
    `;
    return this.totalsDto(rows[0].total_minutes, rows[0].total_labor_cost);
  }

  /** Agregacion por etapa (ADR-04). */
  async totalsByStage(stageId: string): Promise<{ totalLaborCost?: string; totalMinutes: string; totalHours: string }> {
    const rows = await this.prisma.$queryRaw<
      { total_minutes: bigint; total_labor_cost: Prisma.Decimal }[]
    >`
      SELECT
        COALESCE(SUM(minutes), 0) AS total_minutes,
        COALESCE(SUM(labor_cost), 0) AS total_labor_cost
      FROM time_entries
      WHERE stage_id = ${stageId}::uuid
        AND voided_at IS NULL
    `;
    return this.totalsDto(rows[0].total_minutes, rows[0].total_labor_cost);
  }

  private totalsDto(
    totalMinutes: bigint,
    totalLaborCost: Prisma.Decimal,
    financial = true,
  ): { totalLaborCost?: string; totalMinutes: string; totalHours: string } {
    const minutes = Number(totalMinutes);
    return {
      totalMinutes: String(minutes),
      totalHours: (minutes / 60).toFixed(2),
      ...(financial ? { totalLaborCost: totalLaborCost.toFixed(2) } : {}),
    };
  }

  /** Resuelve replay: misma clave y hash devuelve el registro existente sin re-consumir minutos. */
  private async resolveReplay(tx: Tx, clientRequestId: string, hash: string): Promise<TimeEntryFull | null> {
    const existing = await tx.timeEntry.findUnique({ where: { clientRequestId } });
    if (!existing) {
      return null;
    }
    if (existing.requestHash !== hash) {
      throw AppException.conflict(
        'IDEMPOTENCY_KEY_CONFLICT',
        'La clave de idempotencia ya fue usada con contenido diferente',
      );
    }
    // Replay de un registro anulado devuelve el registro existente; no lo reactiva ni duplica.
    return existing;
  }

  private buildWhere(
    projectId: string | undefined,
    filters: TimeEntryQueryDto & { workerId?: string },
  ): Prisma.TimeEntryWhereInput {
    return {
      ...(projectId !== undefined ? { projectId } : {}),
      ...(filters.workerId !== undefined ? { workerId: filters.workerId } : {}),
      ...(filters.from !== undefined || filters.to !== undefined
        ? {
            workedOn: {
              ...(filters.from !== undefined ? { gte: new Date(`${dayOf(filters.from)}T00:00:00.000Z`) } : {}),
              ...(filters.to !== undefined ? { lte: new Date(`${dayOf(filters.to)}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
      ...(filters.itemId ? { itemId: filters.itemId } : {}),
      ...(filters.stageId ? { stageId: filters.stageId } : {}),
      ...(filters.voided === true ? { voidedAt: { not: null } } : {}),
      ...(filters.voided === false ? { voidedAt: null } : {}),
    };
  }
}
