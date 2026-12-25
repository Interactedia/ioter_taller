import { Injectable } from '@nestjs/common';
import { ItemStatus, Prisma, ProjectStatus, Role, StageStatus, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import {
  CancelItemDto,
  CreateItemDto,
  CreateStageDto,
  CreateTaskDto,
  CreateTemplateDto,
  ItemDto,
  ReopenStageDto,
  ReorderStagesDto,
  ReplaceTemplateStagesDto,
  SetStageProgressDto,
  SetStageStatusDto,
  SetTaskStatusDto,
  StageDto,
  TaskDto,
  TemplateDto,
  UpdateItemDto,
  UpdateStageDto,
  UpdateTaskDto,
  UpdateTemplateDto,
} from './dto/production.dto';

type Tx = Prisma.TransactionClient;

const TEMPLATE_SELECT = {
  id: true,
  name: true,
  description: true,
  active: true,
  stages: { select: { name: true, weight: true, position: true }, orderBy: { position: 'asc' as const } },
} satisfies Prisma.ProductionTemplateSelect;

const ITEM_SELECT = {
  id: true,
  projectId: true,
  name: true,
  description: true,
  weight: true,
  position: true,
  status: true,
  cancelledAt: true,
  cancellationReason: true,
} satisfies Prisma.ProjectItemSelect;

const STAGE_SELECT = {
  id: true,
  itemId: true,
  name: true,
  weight: true,
  position: true,
  status: true,
  progress: true,
  plannedStart: true,
  plannedEnd: true,
  startedAt: true,
  completedAt: true,
  responsibleUserId: true,
  notes: true,
  skipReason: true,
  blockReason: true,
} satisfies Prisma.ProjectStageSelect;

const TASK_SELECT = {
  id: true,
  stageId: true,
  title: true,
  description: true,
  status: true,
  responsibleUserId: true,
  dueDate: true,
  completedAt: true,
} satisfies Prisma.StageTaskSelect;

/** Estados de proyecto que congelan la produccion (ADR-07). */
const FROZEN_PROJECT_STATUSES = ['DELIVERED', 'CLOSED', 'CANCELLED'];

/** Estado ordinario derivado del avance (ADR-07). */
function ordinaryStatus(progress: number): StageStatus {
  if (progress === 0) return StageStatus.PENDING;
  if (progress === 100) return StageStatus.COMPLETED;
  return StageStatus.IN_PROGRESS;
}

/**
 * Avance de partida = sum(peso * avance) / sum(peso) excluyendo SKIPPED (ADR-07).
 * Sin etapas aplicables: avance cero. Redondeo solo de presentacion a 2 decimales.
 */
function itemProgress(stages: { weight: number; progress: number; status: StageStatus }[]): number {
  const applicable = stages.filter((s) => s.status !== StageStatus.SKIPPED);
  if (applicable.length === 0) return 0;
  const totalWeight = applicable.reduce((acc, s) => acc + s.weight, 0);
  const weighted = applicable.reduce((acc, s) => acc + s.weight * s.progress, 0);
  return Math.round((weighted / totalWeight) * 10000) / 10000;
}

/**
 * Avance de proyecto = sum(peso_partida * avance_partida) / sum(peso_partida)
 * excluyendo partidas canceladas (ADR-07). Sin partidas aplicables: cero.
 */
function projectProgress(items: { weight: number; status: ItemStatus; progress: number }[]): number {
  const applicable = items.filter((i) => i.status !== ItemStatus.CANCELLED);
  if (applicable.length === 0) return 0;
  const totalWeight = applicable.reduce((acc, i) => acc + i.weight, 0);
  const weighted = applicable.reduce((acc, i) => acc + i.weight * i.progress, 0);
  return Math.round((weighted / totalWeight) * 10000) / 10000;
}

/** Partida completa cuando hay al menos una etapa aplicable y todas estan COMPLETED (ADR-07). */
function isItemComplete(stages: { status: StageStatus }[]): boolean {
  const applicable = stages.filter((s) => s.status !== StageStatus.SKIPPED);
  return applicable.length > 0 && applicable.every((s) => s.status === StageStatus.COMPLETED);
}

@Injectable()
export class ProductionService {
  constructor(private readonly prisma: PrismaService) {}

  toTemplate(template: { id: string; name: string; description: string | null; active: boolean } & {
    stages: { name: string; weight: number; position: number }[];
  }): TemplateDto {
    return {
      id: template.id,
      name: template.name,
      description: template.description,
      active: template.active,
      stages: template.stages,
    };
  }

  toItem(item: Omit<ItemDto, 'progress'>, progress: number): ItemDto {
    return { ...item, progress: Math.round(progress * 100) / 100 };
  }

  toStage(stage: StageDto): StageDto {
    return stage;
  }

  toTask(task: TaskDto): TaskDto {
    return task;
  }

  // ================= Plantillas =================

  async createTemplate(dto: CreateTemplateDto): Promise<TemplateDto> {
    this.assertPositionsUnique(dto.stages.map((s) => s.position));
    const created = await this.prisma.$transaction(async (tx) => {
      const template = await tx.productionTemplate.create({
        data: { name: dto.name, description: dto.description },
      });
      await tx.templateStage.createMany({
        data: dto.stages.map((s) => ({
          templateId: template.id,
          name: s.name,
          weight: s.weight,
          position: s.position,
        })),
      });
      return tx.productionTemplate.findUniqueOrThrow({ where: { id: template.id }, select: TEMPLATE_SELECT });
    });
    return this.toTemplate(created);
  }

  async listTemplates(q: string | undefined, activeOnly: boolean): Promise<TemplateDto[]> {
    const templates = await this.prisma.productionTemplate.findMany({
      where: {
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
        ...(activeOnly ? { active: true } : {}),
      },
      select: TEMPLATE_SELECT,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      take: 100,
    });
    return templates.map((t) => this.toTemplate(t));
  }

  async getTemplate(id: string): Promise<TemplateDto> {
    const template = await this.prisma.productionTemplate.findUnique({ where: { id }, select: TEMPLATE_SELECT });
    if (!template) {
      throw AppException.notFound('TEMPLATE_NOT_FOUND', 'Plantilla no encontrada');
    }
    return this.toTemplate(template);
  }

  async updateTemplate(id: string, dto: UpdateTemplateDto): Promise<TemplateDto> {
    await this.getTemplate(id);
    const updated = await this.prisma.productionTemplate.update({
      where: { id },
      data: {
        ...(dto.name === undefined ? {} : { name: dto.name }),
        ...(dto.description === undefined ? {} : { description: dto.description }),
      },
      select: TEMPLATE_SELECT,
    });
    return this.toTemplate(updated);
  }

  /** Reemplaza el conjunto completo de etapas en transaccion (ADR-06). */
  async replaceTemplateStages(id: string, dto: ReplaceTemplateStagesDto): Promise<TemplateDto> {
    this.assertPositionsUnique(dto.stages.map((s) => s.position));
    await this.getTemplate(id);
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.templateStage.deleteMany({ where: { templateId: id } });
      await tx.templateStage.createMany({
        data: dto.stages.map((s) => ({ templateId: id, name: s.name, weight: s.weight, position: s.position })),
      });
      return tx.productionTemplate.findUniqueOrThrow({ where: { id }, select: TEMPLATE_SELECT });
    });
    return this.toTemplate(updated);
  }

  async archiveTemplate(id: string): Promise<TemplateDto> {
    const template = await this.getTemplate(id);
    if (!template.active) {
      throw AppException.conflict('TEMPLATE_ALREADY_ARCHIVED', 'La plantilla ya esta archivada');
    }
    const updated = await this.prisma.productionTemplate.update({
      where: { id },
      data: { active: false },
      select: TEMPLATE_SELECT,
    });
    return this.toTemplate(updated);
  }

  // ================= Partidas =================

  /** Crea partida y copia etapas de la plantilla en la misma transaccion (ADR-07). */
  async createItem(projectId: string, dto: CreateItemDto): Promise<ItemDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const nextPosition = await this.nextPosition(tx, projectId);
      const item = await tx.projectItem.create({
        data: {
          projectId,
          name: dto.name,
          description: dto.description,
          weight: dto.weight ?? 1,
          position: nextPosition,
        },
      });
      if (dto.templateId !== undefined) {
        await this.copyTemplateStages(tx, dto.templateId, item.id);
      }
      const stages = await tx.projectStage.findMany({ where: { itemId: item.id }, select: STAGE_WEIGHTS });
      return this.toItem({ ...item, ...ITEM_PROJECTION(item) }, itemProgress(stages));
    });
  }

  async listItems(projectId: string): Promise<ItemDto[]> {
    const exists = await this.prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
    if (!exists) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
    // Agregacion de avance con una sola consulta sin N+1 (ADR-06/07).
    const items = await this.prisma.projectItem.findMany({
      where: { projectId },
      select: {
        ...ITEM_SELECT,
        stages: { select: STAGE_WEIGHTS, orderBy: { position: 'asc' } },
      },
      orderBy: { position: 'asc' },
    });
    return items.map((item) =>
      this.toItem({ ...item, ...ITEM_PROJECTION(item) }, itemProgress(item.stages)),
    );
  }

  async getItem(id: string): Promise<ItemDto> {
    const item = await this.prisma.projectItem.findUnique({
      where: { id },
      select: { ...ITEM_SELECT, stages: { select: STAGE_WEIGHTS, orderBy: { position: 'asc' } } },
    });
    if (!item) {
      throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
    }
    return this.toItem({ ...item, ...ITEM_PROJECTION(item) }, itemProgress(item.stages));
  }

  async updateItem(id: string, dto: UpdateItemDto): Promise<ItemDto> {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.projectItem.findUnique({ where: { id }, select: ITEM_SELECT });
      if (!item) {
        throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
      }
      if (item.status === ItemStatus.CANCELLED) {
        throw AppException.conflict('ITEM_CANCELLED', 'No se puede modificar una partida cancelada');
      }
      const project = await this.lockProject(tx, item.projectId);
      if (FROZEN_PROJECT_STATUSES.includes(project.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
      }
      await tx.projectItem.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.description === undefined ? {} : { description: dto.description }),
          ...(dto.weight === undefined ? {} : { weight: dto.weight }),
        },
      });
      return this.recomputeItem(tx, id);
    });
  }

  /** Cancelacion explicita con motivo; conserva costos y excluye del avance (ADR-07). */
  async cancelItem(id: string, dto: CancelItemDto): Promise<ItemDto> {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.projectItem.findUnique({ where: { id }, select: ITEM_SELECT });
      if (!item) {
        throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
      }
      const project = await this.lockProject(tx, item.projectId);
      if (project.status === ProjectStatus.CLOSED || project.status === ProjectStatus.CANCELLED) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
      }
      if (item.status === ItemStatus.CANCELLED) {
        throw AppException.conflict('ITEM_ALREADY_CANCELLED', 'La partida ya esta cancelada');
      }
      await tx.projectItem.update({
        where: { id },
        data: { status: ItemStatus.CANCELLED, cancelledAt: new Date(), cancellationReason: dto.reason },
      });
      return this.recomputeItem(tx, id);
    });
  }

  /** Solo partidas sin registros asociados (sin etapas ni tareas, ADR-07); el resto se cancela. */
  async deleteItem(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const item = await tx.projectItem.findUnique({ where: { id }, select: ITEM_SELECT });
      if (!item) {
        throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
      }
      const stageCount = await tx.projectStage.count({ where: { itemId: id } });
      const taskCount = await tx.stageTask.count({ where: { stage: { itemId: id } } });
      const project = await this.lockProject(tx, item.projectId);
      if (FROZEN_PROJECT_STATUSES.includes(project.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
      }
      if (stageCount > 0 || taskCount > 0) {
        throw AppException.conflict(
          'ITEM_HAS_RECORDS',
          'No se puede eliminar una partida con etapas o tareas; cancele la partida',
        );
      }
      await tx.projectItem.delete({ where: { id } });
    });
  }

  // ================= Etapas =================

  async createStage(itemId: string, dto: CreateStageDto): Promise<StageDto> {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.projectItem.findUnique({ where: { id: itemId }, select: ITEM_SELECT });
      if (!item) {
        throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
      }
      const project = await this.lockProject(tx, item.projectId);
      if (FROZEN_PROJECT_STATUSES.includes(project.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      const maxPosition = await tx.projectStage.aggregate({ where: { itemId }, _max: { position: true } });
      const stage = await tx.projectStage.create({
        data: {
          itemId,
          name: dto.name,
          weight: dto.weight,
          position: (maxPosition._max.position ?? 0) + 1,
          plannedStart: dto.plannedStart ? new Date(dto.plannedStart) : undefined,
          plannedEnd: dto.plannedEnd ? new Date(dto.plannedEnd) : undefined,
          responsibleUserId: dto.responsibleUserId,
        },
        select: STAGE_SELECT,
      });
      return this.toStage({ ...stage });
    });
  }

  async listStages(itemId: string): Promise<StageDto[]> {
    await this.getItem(itemId);
    const stages = await this.prisma.projectStage.findMany({
      where: { itemId },
      select: STAGE_SELECT,
      orderBy: { position: 'asc' },
    });
    return stages.map((s) => this.toStage(s));
  }

  async getStage(id: string): Promise<StageDto> {
    const stage = await this.prisma.projectStage.findUnique({ where: { id }, select: STAGE_SELECT });
    if (!stage) {
      throw AppException.notFound('STAGE_NOT_FOUND', 'Etapa no encontrada');
    }
    return this.toStage(stage);
  }

  async updateStage(id: string, dto: UpdateStageDto): Promise<StageDto> {
    return this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, id);
      if (stage.status === StageStatus.COMPLETED || stage.status === StageStatus.SKIPPED) {
        throw AppException.conflict(
          'STAGE_IMMUTABLE',
          'Reabra la etapa antes de modificarla',
        );
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      await tx.projectStage.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.weight === undefined ? {} : { weight: dto.weight }),
          ...(dto.plannedStart === undefined ? {} : { plannedStart: new Date(dto.plannedStart) }),
          ...(dto.plannedEnd === undefined ? {} : { plannedEnd: new Date(dto.plannedEnd) }),
          ...(dto.responsibleUserId === undefined ? {} : { responsibleUserId: dto.responsibleUserId }),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
        select: STAGE_SELECT,
      });
      return this.recomputeItem(tx, stage.itemId).then(() => this.getStageIn(tx, id));
    });
  }

  /** Avance manual 0-100; estado ordinario derivado; COMPLETED exige tareas DONE (ADR-07). */
  async setStageProgress(id: string, dto: SetStageProgressDto): Promise<StageDto> {
    return this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, id);
      if (stage.status === StageStatus.SKIPPED) {
        throw AppException.conflict('STAGE_SKIPPED', 'Una etapa omitida no admite progreso');
      }
      if (stage.status === StageStatus.COMPLETED && dto.progress < 100) {
        throw AppException.conflict('STAGE_COMPLETED', 'Reabra la etapa antes de reducir el avance');
      }
      if (dto.progress === 100 && stage.status !== StageStatus.COMPLETED) {
        const pending = await tx.stageTask.count({
          where: { stageId: id, status: { not: TaskStatus.DONE } },
        });
        if (pending > 0) {
          throw AppException.conflict(
            'STAGE_TASKS_PENDING',
            'No se puede completar la etapa con tareas pendientes',
          );
        }
      }
      const now = new Date();
      const nextStatus = ordinaryStatus(dto.progress);
      await tx.projectStage.update({
        where: { id },
        data: {
          progress: dto.progress,
          status: nextStatus,
          ...(stage.startedAt === null && dto.progress > 0 ? { startedAt: now } : {}),
          ...(dto.progress === 100 ? { completedAt: now } : { completedAt: null }),
          ...(dto.notes === undefined ? {} : { notes: dto.notes }),
        },
        select: STAGE_SELECT,
      });
      await this.recomputeItem(tx, stage.itemId);
      return this.getStageIn(tx, id);
    });
  }

  /** BLOCKED exige motivo y conserva avance; SKIPPED exige motivo y no omite la ultima aplicable (ADR-07). */
  async setStageStatus(id: string, dto: SetStageStatusDto): Promise<StageDto> {
    return this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, id);
      const current = stage.status;
      if (dto.status === current) {
        throw AppException.conflict('INVALID_TRANSITION', 'La etapa ya se encuentra en ese estado');
      }
      const reason = dto.reason?.trim();
      if ((dto.status === StageStatus.BLOCKED || dto.status === StageStatus.SKIPPED) && !reason) {
        throw AppException.badRequest('REASON_REQUIRED', 'El motivo es obligatorio para bloquear u omitir');
      }
      if (dto.status === StageStatus.BLOCKED) {
        await tx.projectStage.update({
          where: { id },
          data: { status: StageStatus.BLOCKED, blockReason: reason, skipReason: null },
          select: STAGE_SELECT,
        });
      } else if (dto.status === StageStatus.SKIPPED) {
        await this.assertNotLastApplicable(tx, stage.itemId, id);
        await tx.projectStage.update({
          where: { id },
          data: { status: StageStatus.SKIPPED, skipReason: reason, blockReason: null, completedAt: null },
          select: STAGE_SELECT,
        });
      } else {
        // Volver a estados ordinarios solo mediante reopen (COMPLETED exige tareas DONE).
        if (dto.status === StageStatus.COMPLETED) {
          const pending = await tx.stageTask.count({ where: { stageId: id, status: { not: TaskStatus.DONE } } });
          if (pending > 0) {
            throw AppException.conflict('STAGE_TASKS_PENDING', 'No se puede completar la etapa con tareas pendientes');
          }
          // Completar fija avance 100: el estado ordinario se deriva del avance (ADR-07).
          const now = new Date();
          await tx.projectStage.update({
            where: { id },
            data: {
              status: StageStatus.COMPLETED,
              progress: 100,
              completedAt: now,
              ...(stage.startedAt === null ? { startedAt: now } : {}),
              blockReason: null,
              skipReason: null,
            },
            select: STAGE_SELECT,
          });
        } else if (dto.status === StageStatus.PENDING || dto.status === StageStatus.IN_PROGRESS) {
          throw AppException.conflict(
            'INVALID_TRANSITION',
            'Use el endpoint de reapertura para volver a un estado ordinario',
          );
        }
      }
      await this.recomputeItem(tx, stage.itemId);
      return this.getStageIn(tx, id);
    });
  }

  /** Reabrir restablece el estado ordinario segun avance; COMPLETED/SKIPPED reinician a 0 (ADR-07). */
  async reopenStage(id: string, dto: ReopenStageDto): Promise<StageDto> {
    return this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, id);
      if (stage.status !== StageStatus.COMPLETED && stage.status !== StageStatus.SKIPPED && stage.status !== StageStatus.BLOCKED) {
        throw AppException.conflict('INVALID_TRANSITION', 'Solo se reabren etapas completadas, omitidas o bloqueadas');
      }
      const resetToZero = stage.status === StageStatus.COMPLETED || stage.status === StageStatus.SKIPPED;
      const nextProgress = resetToZero ? 0 : stage.progress;
      await tx.projectStage.update({
        where: { id },
        data: {
          progress: nextProgress,
          status: ordinaryStatus(nextProgress),
          blockReason: null,
          skipReason: null,
          ...(resetToZero ? { completedAt: null } : {}),
        },
        select: STAGE_SELECT,
      });
      await this.recomputeItem(tx, stage.itemId);
      return this.getStageIn(tx, id);
    });
  }

  /** Reordenar conjunto exacto con posiciones temporales para evitar colisiones (ADR-07). */
  async reorderStages(itemId: string, dto: ReorderStagesDto): Promise<StageDto[]> {
    const uniqueIds = [...new Set(dto.orderedIds)];
    if (uniqueIds.length !== dto.orderedIds.length) {
      throw AppException.badRequest('REORDER_INVALID', 'orderedIds contiene duplicados');
    }
    return this.prisma.$transaction(async (tx) => {
      const item = await this.getItemIn(tx, itemId);
      // Bloquear la partida (y su proyecto) serializa reordenamientos concurrentes (ADR-04).
      await this.lockProject(tx, item.projectId);
      const stages = await tx.projectStage.findMany({
        where: { itemId },
        select: { id: true },
      });
      const stageIds = new Set(stages.map((s) => s.id));
      if (stages.length !== dto.orderedIds.length || !dto.orderedIds.every((id) => stageIds.has(id))) {
        throw AppException.badRequest('REORDER_INVALID', 'orderedIds no corresponde al conjunto completo de etapas');
      }
      // Posiciones temporales desplazadas para evitar colision con UNIQUE(item_id, position)
      // y con el CHECK position > 0.
      const offset = 1_000_000;
      await Promise.all(
        dto.orderedIds.map((id, index) =>
          tx.projectStage.update({ where: { id }, data: { position: offset + index } }),
        ),
      );
      await Promise.all(
        dto.orderedIds.map((id, index) =>
          tx.projectStage.update({ where: { id }, data: { position: index + 1 } }),
        ),
      );
      void item;
      return this.listStagesIn(tx, itemId);
    }).catch((error: unknown) => {
      // Conflictos transaccionales concurrentes se responden 409, nunca 500 (ADR-04).
      const code = (error as { code?: string })?.code;
      const message = String((error as { message?: string })?.message ?? '');
      if (
        code === 'P2034' ||
        code === 'P2002' ||
        message.includes('deadlock') ||
        message.includes('could not obtain lock')
      ) {
        throw AppException.conflict('REORDER_CONFLICT', 'Conflicto de reordenamiento concurrente; reintente');
      }
      throw error;
    });
  }

  /** No borrar etapas con horas, documentos, tareas o progreso (ADR-07). Horas y documentos llegan con U06/U08. */
  async deleteStage(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, id);
      const item = await this.getItemIn(tx, stage.itemId);
      const project = await this.lockProject(tx, item.projectId);
      if (FROZEN_PROJECT_STATUSES.includes(project.status)) {
        throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
      }
      if (item.status === ItemStatus.CANCELLED) {
        throw AppException.conflict('ITEM_CANCELLED', 'No se puede modificar una partida cancelada');
      }
      if (item.status === ItemStatus.COMPLETED) {
        throw AppException.conflict('ITEM_COMPLETED', 'No se puede modificar una partida completada; reabra primero');
      }
      const taskCount = await tx.stageTask.count({ where: { stageId: id } });
      if (taskCount > 0) {
        throw AppException.conflict('STAGE_HAS_TASKS', 'No se puede eliminar una etapa con tareas');
      }
      if (stage.progress > 0) {
        throw AppException.conflict('STAGE_HAS_PROGRESS', 'No se puede eliminar una etapa con progreso registrado');
      }
      const remaining = await tx.projectStage.count({ where: { itemId: stage.itemId, id: { not: id } } });
      if (remaining === 0 && item.status === ItemStatus.ACTIVE && project.status === ProjectStatus.ACTIVE) {
        throw AppException.conflict(
          'LAST_APPLICABLE_STAGE',
          'Una partida activa en proyecto activo debe conservar al menos una etapa',
        );
      }
      await tx.projectStage.delete({ where: { id } });
      await this.recomputeItem(tx, stage.itemId);
    });
  }

  // ================= Tareas =================

  async createTask(stageId: string, dto: CreateTaskDto): Promise<TaskDto> {
    return this.prisma.$transaction(async (tx) => {
      const stage = await this.lockStage(tx, stageId);
      await this.assertProjectMutable(tx, stage.itemId);
      if (stage.status === StageStatus.COMPLETED) {
        throw AppException.conflict(
          'STAGE_COMPLETED',
          'Reabra la etapa antes de agregar tareas',
        );
      }
      if (stage.status === StageStatus.SKIPPED) {
        throw AppException.conflict('STAGE_SKIPPED', 'No se pueden agregar tareas a una etapa omitida');
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      const task = await tx.stageTask.create({
        data: {
          stageId,
          title: dto.title,
          description: dto.description,
          responsibleUserId: dto.responsibleUserId,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        },
        select: TASK_SELECT,
      });
      return this.toTask(task);
    });
  }

  async listTasks(stageId: string): Promise<TaskDto[]> {
    await this.getStage(stageId);
    const tasks = await this.prisma.stageTask.findMany({
      where: { stageId },
      select: TASK_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return tasks.map((t) => this.toTask(t));
  }

  async getTask(id: string): Promise<TaskDto> {
    const task = await this.prisma.stageTask.findUnique({ where: { id }, select: TASK_SELECT });
    if (!task) {
      throw AppException.notFound('TASK_NOT_FOUND', 'Tarea no encontrada');
    }
    return this.toTask(task);
  }

  async updateTask(id: string, dto: UpdateTaskDto): Promise<TaskDto> {
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.stageTask.findUnique({ where: { id }, select: TASK_SELECT });
      if (!task) {
        throw AppException.notFound('TASK_NOT_FOUND', 'Tarea no encontrada');
      }
      const stage = await this.lockStage(tx, task.stageId);
      await this.assertProjectMutable(tx, stage.itemId);
      if (stage.status === StageStatus.COMPLETED) {
        throw AppException.conflict('STAGE_COMPLETED', 'Reabra la etapa antes de modificar tareas');
      }
      if (dto.responsibleUserId !== undefined) {
        await this.assertValidResponsible(tx, dto.responsibleUserId);
      }
      const updated = await tx.stageTask.update({
        where: { id },
        data: {
          ...(dto.title === undefined ? {} : { title: dto.title }),
          ...(dto.description === undefined ? {} : { description: dto.description }),
          ...(dto.responsibleUserId === undefined ? {} : { responsibleUserId: dto.responsibleUserId }),
          ...(dto.dueDate === undefined ? {} : { dueDate: new Date(dto.dueDate) }),
        },
        select: TASK_SELECT,
      });
      return this.toTask(updated);
    });
  }

  /** DONE fija completed_at; volver de DONE a otro estado exige reabrir la etapa (ADR-07). */
  async setTaskStatus(id: string, dto: SetTaskStatusDto): Promise<TaskDto> {
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.stageTask.findUnique({ where: { id }, select: TASK_SELECT });
      if (!task) {
        throw AppException.notFound('TASK_NOT_FOUND', 'Tarea no encontrada');
      }
      const stage = await this.lockStage(tx, task.stageId);
      await this.assertProjectMutable(tx, stage.itemId);
      if (task.status === TaskStatus.DONE && dto.status !== TaskStatus.DONE) {
        throw AppException.conflict(
          'TASK_DONE_IMMUTABLE',
          'Reabra la etapa antes de regresar una tarea desde DONE',
        );
      }
      if (stage.status === StageStatus.COMPLETED) {
        throw AppException.conflict('STAGE_COMPLETED', 'Reabra la etapa antes de modificar tareas');
      }
      const updated = await tx.stageTask.update({
        where: { id },
        data: {
          status: dto.status,
          ...(dto.status === TaskStatus.DONE ? { completedAt: new Date() } : { completedAt: null }),
        },
        select: TASK_SELECT,
      });
      return this.toTask(updated);
    });
  }

  /** Tareas solo se eliminan con etapa no completada; la eliminacion no altera el avance (ADR-07). */
  async deleteTask(id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const task = await tx.stageTask.findUnique({ where: { id }, select: TASK_SELECT });
      if (!task) {
        throw AppException.notFound('TASK_NOT_FOUND', 'Tarea no encontrada');
      }
      const stage = await this.lockStage(tx, task.stageId);
      await this.assertProjectMutable(tx, stage.itemId);
      if (stage.status === StageStatus.COMPLETED) {
        throw AppException.conflict('STAGE_COMPLETED', 'Reabra la etapa antes de eliminar tareas');
      }
      await tx.stageTask.delete({ where: { id } });
    });
  }

  // ================= Calculo de avances =================

  /** Progreso de un item desde sus etapas (una consulta, sin N+1). */
  async itemProgressOf(itemId: string): Promise<number> {
    const stages = await this.prisma.projectStage.findMany({
      where: { itemId },
      select: STAGE_WEIGHTS,
    });
    return itemProgress(stages);
  }

  /** Progreso de un proyecto: una consulta con partidas y sus etapas agregadas. */
  async projectProgressOf(projectId: string): Promise<number> {
    const items = await this.prisma.projectItem.findMany({
      where: { projectId },
      select: { weight: true, status: true, stages: { select: STAGE_WEIGHTS } },
    });
    return projectProgress(
      items.map((i) => ({ weight: i.weight, status: i.status, progress: itemProgress(i.stages) })),
    );
  }

  /**
   * Validaciones de produccion para transiciones de proyecto (ADR-07).
   * ACTIVE exige al menos una partida activa con etapas.
   * DELIVERED exige al menos una partida no cancelada y todas completas.
   */
  async assertTransitionAllowed(
    tx: Tx,
    projectId: string,
    toStatus: ProjectStatus,
  ): Promise<void> {
    const items = await tx.projectItem.findMany({
      where: { projectId },
      select: { id: true, status: true, stages: { select: STAGE_WEIGHTS } },
    });
    if (toStatus === ProjectStatus.ACTIVE) {
      const activeWithStages = items.some(
        (i) => i.status === ItemStatus.ACTIVE && i.stages.length > 0,
      );
      if (!activeWithStages) {
        throw AppException.conflict(
          'PRODUCTION_INCOMPLETE',
          'Para activar el proyecto se requiere al menos una partida activa con etapas',
        );
      }
    }
    if (toStatus === ProjectStatus.DELIVERED) {
      const deliverable = items.filter((i) => i.status !== ItemStatus.CANCELLED);
      const anyDeliverable = deliverable.length > 0;
      const allComplete = deliverable.every((i) => isItemComplete(i.stages));
      if (!anyDeliverable || !allComplete) {
        throw AppException.conflict(
          'PRODUCTION_INCOMPLETE',
          'No se puede entregar: se requieren partidas no canceladas y todas completas',
        );
      }
    }
  }

  // ================= Helpers privados =================

  /** Recalcula el estado de la partida en transaccion tras cambiar etapas (ADR-07). */
  private async recomputeItem(tx: Tx, itemId: string): Promise<ItemDto> {
    const item = await tx.projectItem.findUniqueOrThrow({ where: { id: itemId }, select: ITEM_SELECT });
    const stages = await tx.projectStage.findMany({ where: { itemId }, select: STAGE_WEIGHTS });
    if (item.status === ItemStatus.ACTIVE && isItemComplete(stages)) {
      await tx.projectItem.update({ where: { id: itemId }, data: { status: ItemStatus.COMPLETED } });
      item.status = ItemStatus.COMPLETED;
    } else if (item.status === ItemStatus.COMPLETED && !isItemComplete(stages)) {
      await tx.projectItem.update({ where: { id: itemId }, data: { status: ItemStatus.ACTIVE } });
      item.status = ItemStatus.ACTIVE;
    }
    return this.toItem({ ...item, ...ITEM_PROJECTION(item) }, itemProgress(stages));
  }

  private async copyTemplateStages(tx: Tx, templateId: string, itemId: string): Promise<void> {
    const template = await tx.productionTemplate.findUnique({
      where: { id: templateId },
      select: { id: true, active: true, stages: { orderBy: { position: 'asc' } } },
    });
    if (!template || !template.active) {
      throw AppException.notFound('TEMPLATE_NOT_FOUND', 'Plantilla no encontrada o archivada');
    }
    await tx.projectStage.createMany({
      data: template.stages.map((s) => ({
        itemId,
        name: s.name,
        weight: s.weight,
        position: s.position,
      })),
    });
  }

  private async nextPosition(tx: Tx, projectId: string): Promise<number> {
    const max = await tx.projectItem.aggregate({ where: { projectId }, _max: { position: true } });
    return (max._max.position ?? 0) + 1;
  }

  /** Bloquea la fila del proyecto y devuelve su estado; revalidar tras el bloqueo (ADR-04). */
  private async lockProject(tx: Tx, projectId: string): Promise<{ id: string; status: ProjectStatus }> {
    const locked = await tx.$queryRaw<{ id: string; status: ProjectStatus }[]>`
      SELECT id, status FROM projects WHERE id = ${projectId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw AppException.notFound('PROJECT_NOT_FOUND', 'Proyecto no encontrado');
    }
    return locked[0];
  }

  private async lockStage(
    tx: Tx,
    stageId: string,
  ): Promise<{ id: string; itemId: string; status: StageStatus; progress: number; startedAt: Date | null }> {
    const locked = await tx.$queryRaw<
      { id: string; item_id: string; status: StageStatus; progress: number; started_at: Date | null }[]
    >`
      SELECT id, item_id, status, progress, started_at FROM project_stages WHERE id = ${stageId}::uuid FOR UPDATE
    `;
    if (locked.length === 0) {
      throw AppException.notFound('STAGE_NOT_FOUND', 'Etapa no encontrada');
    }
    const row = locked[0];
    return {
      id: row.id,
      itemId: row.item_id,
      status: row.status,
      progress: row.progress,
      startedAt: row.started_at,
    };
  }

  private async assertProjectMutable(tx: Tx, itemId: string): Promise<void> {
    const item = await this.getItemIn(tx, itemId);
    const project = await this.lockProject(tx, item.projectId);
    if (FROZEN_PROJECT_STATUSES.includes(project.status)) {
      throw AppException.conflict('PROJECT_IMMUTABLE', 'No se puede modificar produccion en este estado del proyecto');
    }
    if (item.status === ItemStatus.CANCELLED) {
      throw AppException.conflict('ITEM_CANCELLED', 'No se puede modificar una partida cancelada');
    }
    if (item.status === ItemStatus.COMPLETED) {
      throw AppException.conflict('ITEM_COMPLETED', 'No se puede modificar una partida completada; reabra primero');
    }
  }

  private async assertNotLastApplicable(tx: Tx, itemId: string, stageId: string): Promise<void> {
    const stages = await tx.projectStage.findMany({ where: { itemId }, select: STAGE_WEIGHTS });
    const others = stages.filter((s) => s.id !== stageId && s.status !== StageStatus.SKIPPED);
    if (others.length === 0) {
      throw AppException.conflict('LAST_APPLICABLE_STAGE', 'No se puede omitir la ultima etapa aplicable');
    }
  }

  private async assertValidResponsible(tx: Tx, userId: string): Promise<void> {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { active: true } });
    if (!user || !user.active) {
      throw AppException.badRequest('INVALID_RESPONSIBLE', 'El responsable debe ser un usuario activo');
    }
  }

  private async getItemIn(tx: Tx, itemId: string): Promise<{ id: string; projectId: string; status: ItemStatus }> {
    const item = await tx.projectItem.findUnique({
      where: { id: itemId },
      select: { id: true, projectId: true, status: true },
    });
    if (!item) {
      throw AppException.notFound('ITEM_NOT_FOUND', 'Partida no encontrada');
    }
    return item;
  }

  private async getStageIn(tx: Tx, stageId: string): Promise<StageDto> {
    const stage = await tx.projectStage.findUnique({ where: { id: stageId }, select: STAGE_SELECT });
    if (!stage) {
      throw AppException.notFound('STAGE_NOT_FOUND', 'Etapa no encontrada');
    }
    return this.toStage(stage);
  }

  private async listStagesIn(tx: Tx, itemId: string): Promise<StageDto[]> {
    const stages = await tx.projectStage.findMany({
      where: { itemId },
      select: STAGE_SELECT,
      orderBy: { position: 'asc' },
    });
    return stages.map((s) => this.toStage(s));
  }

  private assertPositionsUnique(positions: number[]): void {
    if (new Set(positions).size !== positions.length) {
      throw AppException.badRequest('POSITIONS_DUPLICATED', 'Las posiciones de etapas no pueden repetirse');
    }
  }
}

const STAGE_WEIGHTS = { id: true, weight: true, progress: true, status: true } as const;

function ITEM_PROJECTION(item: {
  id: string;
  projectId: string;
  name: string;
  description: string | null;
  weight: number;
  position: number;
  status: ItemStatus;
  cancelledAt: Date | null;
  cancellationReason: string | null;
}) {
  return {
    id: item.id,
    projectId: item.projectId,
    name: item.name,
    description: item.description,
    weight: item.weight,
    position: item.position,
    status: item.status,
    cancelledAt: item.cancelledAt,
    cancellationReason: item.cancellationReason,
  };
}
