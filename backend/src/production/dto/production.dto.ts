import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ItemStatus, StageStatus, TaskStatus } from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const NAME_OPTS = { minLength: 1, maxLength: 200 } as const;

function NameString(): PropertyDecorator[] {
  return [IsString(), MinLength(1), MaxLength(200)];
}

// ---------- Plantillas ----------

export class TemplateStageInputDto {
  @ApiProperty(NAME_OPTS)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiProperty({ minimum: 1, description: 'Peso entero positivo.' })
  @IsInt()
  @Min(1)
  weight: number;

  @ApiProperty({ minimum: 1, description: 'Posicion de presentacion, entero positivo.' })
  @IsInt()
  @Min(1)
  position: number;
}

export class CreateTemplateDto {
  @ApiProperty(NAME_OPTS)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ type: [TemplateStageInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  stages: TemplateStageInputDto[];
}

export class UpdateTemplateDto {
  @ApiPropertyOptional(NAME_OPTS)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;
}

export class ReplaceTemplateStagesDto {
  @ApiProperty({ type: [TemplateStageInputDto] })
  @IsArray()
  @ArrayNotEmpty()
  stages: TemplateStageInputDto[];
}

export class TemplateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty()
  active: boolean;

  @ApiPropertyOptional({ type: [TemplateStageInputDto] })
  stages?: TemplateStageInputDto[];
}

// ---------- Partidas ----------

export class CreateItemDto {
  @ApiProperty(NAME_OPTS)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ minimum: 1, default: 1, description: 'Peso relativo entero positivo.' })
  @IsOptional()
  @IsInt()
  @Min(1)
  weight?: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Plantilla cuyas etapas se copian a la partida.' })
  @IsOptional()
  @IsUUID()
  templateId?: string;
}

export class UpdateItemDto {
  @ApiPropertyOptional(NAME_OPTS)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  weight?: number;
}

export class CancelItemDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class ItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty()
  weight: number;

  @ApiProperty()
  position: number;

  @ApiProperty({ enum: ItemStatus })
  status: ItemStatus;

  @ApiProperty({ description: 'Avance ponderado 0-100; sin etapas aplicables es 0.' })
  progress: number;

  @ApiProperty({ nullable: true, format: 'date-time' })
  cancelledAt: Date | null;

  @ApiProperty({ nullable: true, type: String })
  cancellationReason: string | null;
}

// ---------- Etapas ----------

export class CreateStageDto {
  @ApiProperty(NAME_OPTS)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  weight: number;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  plannedStart?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  plannedEnd?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;
}

export class UpdateStageDto {
  @ApiPropertyOptional(NAME_OPTS)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  weight?: number;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  plannedStart?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  plannedEnd?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class SetStageProgressDto {
  @ApiProperty({ minimum: 0, maximum: 100 })
  @IsInt()
  @Min(0)
  @Max(100)
  progress: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class SetStageStatusDto {
  @ApiProperty({ enum: StageStatus })
  @IsEnum(StageStatus)
  status: StageStatus;

  @ApiPropertyOptional({ maxLength: 500, description: 'Motivo obligatorio para BLOCKED y SKIPPED.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class ReopenStageDto {
  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class ReorderStagesDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Conjunto exacto de IDs en el nuevo orden.' })
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('4', { each: true })
  orderedIds: string[];
}

export class StageDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  itemId: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  weight: number;

  @ApiProperty()
  position: number;

  @ApiProperty({ enum: StageStatus })
  status: StageStatus;

  @ApiProperty({ minimum: 0, maximum: 100 })
  progress: number;

  @ApiProperty({ nullable: true, format: 'date' })
  plannedStart: Date | null;

  @ApiProperty({ nullable: true, format: 'date' })
  plannedEnd: Date | null;

  @ApiProperty({ nullable: true, format: 'date-time' })
  startedAt: Date | null;

  @ApiProperty({ nullable: true, format: 'date-time' })
  completedAt: Date | null;

  @ApiProperty({ nullable: true, format: 'uuid' })
  responsibleUserId: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty({ nullable: true, type: String })
  skipReason: string | null;

  @ApiProperty({ nullable: true, type: String })
  blockReason: string | null;
}

// ---------- Tareas ----------

export class CreateTaskDto {
  @ApiProperty(NAME_OPTS)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class UpdateTaskDto {
  @ApiPropertyOptional(NAME_OPTS)
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;
}

export class SetTaskStatusDto {
  @ApiProperty({ enum: TaskStatus })
  @IsEnum(TaskStatus)
  status: TaskStatus;
}

export class TaskDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  stageId: string;

  @ApiProperty()
  title: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ enum: TaskStatus })
  status: TaskStatus;

  @ApiProperty({ nullable: true, format: 'uuid' })
  responsibleUserId: string | null;

  @ApiProperty({ nullable: true, format: 'date' })
  dueDate: Date | null;

  @ApiProperty({ nullable: true, format: 'date-time' })
  completedAt: Date | null;
}
