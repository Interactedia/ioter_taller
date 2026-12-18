import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { PaginationQueryDto } from '../../common/pagination';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

const MONEY_RATE_PATTERN = '^\\d+(\\.\\d{1,4})?$';
const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

export class CreateWorkerDto {
  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  specialty?: string;
}

export class UpdateWorkerDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  specialty?: string;
}

export class WorkerDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  specialty: string | null;

  @ApiProperty({ description: 'Trabajador activo; los archivados conservan historial.' })
  active: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt: Date;
}

export class WorkerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filtro por nombre o especialidad.' })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  q?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Filtra por activo (no desactivado): true/false.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  active?: boolean;
}

export class CreateWorkerRateDto {
  @ApiProperty({ format: 'date', description: 'Inicio de vigencia de la tarifa.' })
  @Matches(DATE_PATTERN)
  @IsDateString()
  effectiveFrom: string;

  @ApiProperty({
    description: 'Costo por hora, string decimal no negativo (4 decimales maximo).',
    example: '100.0000',
  })
  @Matches(MONEY_RATE_PATTERN)
  hourlyRate: string;
}

export class WorkerRateDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  workerId: string;

  @ApiProperty({ format: 'date' })
  effectiveFrom: Date;

  @ApiProperty({ description: 'Costo por hora.', example: '100.0000' })
  hourlyRate: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;
}

export class CreateTimeEntryDto {
  @ApiProperty({ format: 'uuid', description: 'Clave de idempotencia, unica por tabla de horas.' })
  @IsUUID()
  clientRequestId: string;

  @ApiProperty({ format: 'uuid', description: 'Trabajador activo con tarifa aplicable.' })
  @IsUUID()
  workerId: string;

  @ApiProperty({ format: 'date', description: 'Fecha trabajada; no futura.' })
  @Matches(DATE_PATTERN)
  @IsDateString()
  workedOn: string;

  @ApiProperty({ minimum: 1, maximum: 1440, description: 'Duracion en minutos enteros.' })
  @IsInt()
  @Min(1)
  @Max(1440)
  minutes: number;

  @ApiPropertyOptional({ format: 'uuid', description: 'Partida del mismo proyecto; opcional.' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Etapa de la partida indicada; opcional; implica partida.' })
  @IsOptional()
  @IsUUID()
  stageId?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}

export class TimeEntryOperationalDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  itemId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  stageId: string | null;

  @ApiProperty({ format: 'uuid' })
  workerId: string;

  @ApiProperty({ format: 'date' })
  workedOn: Date;

  @ApiProperty()
  minutes: number;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty({ format: 'uuid' })
  clientRequestId: string;

  @ApiProperty({ format: 'uuid' })
  createdBy: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ format: 'date-time', nullable: true })
  voidedAt: Date | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  voidedBy: string | null;

  @ApiProperty({ nullable: true, type: String })
  voidReason: string | null;
}

export class TimeEntryFinancialDto extends TimeEntryOperationalDto {
  @ApiProperty({ description: 'Tarifa historica aplicada (MXN/hora).', example: '100.0000' })
  hourlyRateSnapshot: string;

  @ApiProperty({ description: 'Costo laboral historico (MXN).', example: '800.00' })
  laborCost: string;
}

export class VoidTimeEntryDto {
  @ApiProperty({ maxLength: 500, description: 'Motivo obligatorio de la anulacion.' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class TimeEntryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por trabajador.' })
  @IsOptional()
  @IsUUID()
  workerId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por partida.' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por etapa.' })
  @IsOptional()
  @IsUUID()
  stageId?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Fecha trabajada desde (inclusive).' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Fecha trabajada hasta (inclusive).' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  @IsDateString()
  to?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Filtra por anulacion: true/false.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  voided?: boolean;
}

export class TimeEntryTotalsDto {
  @ApiProperty({ description: 'Minutos vigentes (no anulados).', example: '780' })
  totalMinutes: string;

  @ApiProperty({ description: 'Horas vigentes (minutos / 60, 2 decimales).', example: '13.00' })
  totalHours: string;

  @ApiProperty({ description: 'Costo laboral vigente (solo ADMIN y FINANCE).', example: '1400.00' })
  totalLaborCost: string;
}
