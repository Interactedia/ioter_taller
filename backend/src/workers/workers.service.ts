import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors';
import { ListResponseDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateWorkerDto,
  UpdateWorkerDto,
  WorkerDto,
  CreateWorkerRateDto,
  WorkerRateDto,
} from './dto/worker.dto';

const WORKER_SELECT = {
  id: true,
  name: true,
  specialty: true,
  active: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.WorkerSelect;

const RATE_SELECT = {
  id: true,
  workerId: true,
  effectiveFrom: true,
  hourlyRate: true,
  createdAt: true,
} satisfies Prisma.WorkerRateSelect;

@Injectable()
export class WorkersService {
  constructor(private readonly prisma: PrismaService) {}

  toDto(worker: Prisma.WorkerGetPayload<{ select: typeof WORKER_SELECT }>): WorkerDto {
    return {
      id: worker.id,
      name: worker.name,
      specialty: worker.specialty,
      active: worker.active,
      createdAt: worker.createdAt,
      updatedAt: worker.updatedAt,
    };
  }

  toRateDto(rate: Prisma.WorkerRateGetPayload<{ select: typeof RATE_SELECT }>): WorkerRateDto {
    return {
      id: rate.id,
      workerId: rate.workerId,
      effectiveFrom: rate.effectiveFrom,
      hourlyRate: rate.hourlyRate.toFixed(4),
      createdAt: rate.createdAt,
    };
  }

  /** Catalogo de trabajadores; los desactivados conservan historial (ADR-03). */
  async list(query: { q?: string; active?: boolean }, page: number, limit: number): Promise<ListResponseDto<WorkerDto>> {
    const where: Prisma.WorkerWhereInput = {
      ...(query.active !== undefined ? { active: query.active } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { specialty: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.worker.count({ where }),
      this.prisma.worker.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: WORKER_SELECT,
      }),
    ]);
    return { items: items.map((w) => this.toDto(w)), page, limit, total };
  }

  async get(id: string): Promise<WorkerDto> {
    const worker = await this.prisma.worker.findUnique({ where: { id }, select: WORKER_SELECT });
    if (!worker) {
      throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
    }
    return this.toDto(worker);
  }

  /** Crea trabajador sin cuenta de usuario (ROL-D06). */
  async create(dto: CreateWorkerDto): Promise<WorkerDto> {
    const created = await this.prisma.worker
      .create({
        data: { name: dto.name.trim(), specialty: dto.specialty?.trim() || null },
        select: WORKER_SELECT,
      })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw AppException.conflict('WORKER_NAME_EXISTS', 'Ya existe un trabajador activo con ese nombre');
        }
        throw error;
      });
    return this.toDto(created);
  }

  async update(id: string, dto: UpdateWorkerDto): Promise<WorkerDto> {
    return this.prisma.$transaction(async (tx) => {
      const worker = await tx.worker.findUnique({ where: { id }, select: { id: true } });
      if (!worker) {
        throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
      }
      const updated = await tx.worker
        .update({
          where: { id },
          data: {
            ...(dto.name === undefined ? {} : { name: dto.name.trim() }),
            ...(dto.specialty === undefined ? {} : { specialty: dto.specialty.trim() || null }),
          },
          select: WORKER_SELECT,
        })
        .catch((error) => {
          if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
            throw AppException.conflict('WORKER_NAME_EXISTS', 'Ya existe un trabajador activo con ese nombre');
          }
          throw error;
        });
      return this.toDto(updated);
    });
  }

  /** Desactiva (archive) en lugar de eliminar; conserva horas y tarifas historicas (ADR-06). */
  async deactivate(id: string): Promise<WorkerDto> {
    return this.prisma.$transaction(async (tx) => {
      const worker = await tx.worker.findUnique({ where: { id }, select: { id: true, active: true } });
      if (!worker) {
        throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
      }
      if (!worker.active) {
        throw AppException.conflict('WORKER_ALREADY_DEACTIVATED', 'El trabajador ya esta desactivado');
      }
      const updated = await tx.worker.update({
        where: { id },
        data: { active: false },
        select: WORKER_SELECT,
      });
      return this.toDto(updated);
    });
  }

  /**
   * Historial de tarifas del trabajador (ADR-06: A y F). Historico inmutable:
   * insertar cambios con nueva vigencia, sin edicion retrospectiva (ADR-07).
   */
  async listRates(workerId: string): Promise<WorkerRateDto[]> {
    await this.assertWorker(workerId);
    const rates = await this.prisma.workerRate.findMany({
      where: { workerId },
      orderBy: [{ effectiveFrom: 'desc' }, { id: 'asc' }],
      select: RATE_SELECT,
    });
    return rates.map((r) => this.toRateDto(r));
  }

  /** Inserta tarifa con vigencia; UNIQUE(worker_id, effective_from) evita duplicados. */
  async createRate(workerId: string, dto: CreateWorkerRateDto): Promise<WorkerRateDto> {
    const worker = await this.prisma.worker.findUnique({
      where: { id: workerId },
      select: { id: true, active: true },
    });
    if (!worker) {
      throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
    }
    if (!worker.active) {
      throw AppException.conflict(
        'WORKER_DEACTIVATED',
        'No se admiten nuevos registros para trabajadores desactivados',
      );
    }
    const rate = await this.prisma.workerRate
      .create({
        data: {
          workerId,
          effectiveFrom: new Date(`${dto.effectiveFrom.slice(0, 10)}T00:00:00.000Z`),
          hourlyRate: new Prisma.Decimal(dto.hourlyRate),
        },
        select: RATE_SELECT,
      })
      .catch((error) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          throw AppException.conflict(
            'WORKER_RATE_DUPLICATE',
            'Ya existe una tarifa con la misma fecha de vigencia',
          );
        }
        throw error;
      });
    return this.toRateDto(rate);
  }

  private async assertWorker(workerId: string): Promise<void> {
    const worker = await this.prisma.worker.findUnique({ where: { id: workerId }, select: { id: true } });
    if (!worker) {
      throw AppException.notFound('WORKER_NOT_FOUND', 'Trabajador no encontrado');
    }
  }
}
