import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  Matches,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const MONEY_PATTERN = '^\\d+(\\.\\d{1,2})?$';

export class CreateProjectDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  customerId: string;

  @ApiProperty({ maxLength: 200 })
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ description: 'Importe neto de venta, string decimal no negativo.', example: '15000.00' })
  @Matches(MONEY_PATTERN)
  saleAmount: string;

  @ApiProperty({ description: 'IVA de venta separado del neto, string decimal no negativo.', example: '2400.00' })
  @Matches(MONEY_PATTERN)
  saleTax: string;

  @ApiPropertyOptional({ description: 'Presupuesto, string decimal no negativo.' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  budgetAmount?: string;

  @ApiPropertyOptional({ description: 'Estimacion de costo restante, string decimal no negativo.' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  remainingCostEstimate?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;
}

export class UpdateProjectOperationalDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiPropertyOptional({ format: 'date' })
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;
}

export class UpdateProjectFinancialDto {
  @ApiPropertyOptional({ description: 'Importe neto de venta, string decimal no negativo.' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  saleAmount?: string;

  @ApiPropertyOptional({ description: 'IVA de venta, string decimal no negativo.' })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  saleTax?: string;

  // D-U09: null representa "desconocido" y se vuelve undefined para que el
  // servicio lo trate como ausencia, nunca como cero implicito.
  @ApiPropertyOptional({ description: 'Presupuesto, string decimal no negativo; null lo desconoce.' })
  @IsOptional()
  @Transform(({ value }) => (value === null ? undefined : value))
  @Matches(MONEY_PATTERN)
  budgetAmount?: string;

  @ApiPropertyOptional({ description: 'Estimacion de costo restante, string decimal no negativo; null la desconoce.' })
  @IsOptional()
  @Transform(({ value }) => (value === null ? undefined : value))
  @Matches(MONEY_PATTERN)
  remainingCostEstimate?: string;
}

export class TransitionProjectDto {
  @ApiProperty({ enum: ProjectStatus })
  @IsEnum(ProjectStatus)
  status: ProjectStatus;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/** Proyeccion operativa: sin importes ni costos (ADR-05). */
export class ProjectOperationalDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ description: 'Folio comercial, string; visible como IOT-{folio}.' })
  folio: string;

  @ApiProperty({ format: 'uuid' })
  customerId: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ enum: ProjectStatus })
  status: ProjectStatus;

  @ApiProperty({ description: 'Avance ponderado; 0 hasta U03 (partidas y etapas).' })
  progress: number;

  @ApiProperty({ nullable: true, format: 'date' })
  startDate: Date | null;

  @ApiProperty({ nullable: true, format: 'date' })
  dueDate: Date | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  deliveredAt: Date | null;

  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  closedAt: Date | null;

  @ApiProperty({ nullable: true, format: 'uuid' })
  responsibleUserId: string | null;
}

/** Proyeccion financiera: operativa mas importes (ADR-05). Exclusiva de ADMIN y FINANCE. */
export class ProjectFinancialDto extends ProjectOperationalDto {
  @ApiProperty({ description: 'Importe neto de venta, string decimal.' })
  saleAmount: string;

  @ApiProperty({ description: 'IVA de venta, string decimal.' })
  saleTax: string;

  @ApiProperty({ description: 'Total contratado (neto + IVA), string decimal.' })
  saleTotal: string;

  @ApiProperty({ description: 'Cobrado vigente (pagos no anulados), string decimal.' })
  collected: string;

  @ApiProperty({ description: 'Saldo pendiente (total - cobrado), string decimal.' })
  receivable: string;

  @ApiProperty({ enum: ['UNPAID', 'PARTIAL', 'PAID'], description: 'Estado financiero derivado, nunca persistido.' })
  financialStatus: 'UNPAID' | 'PARTIAL' | 'PAID';

  @ApiProperty({ nullable: true, description: 'Presupuesto, string decimal.' })
  budgetAmount: string | null;

  @ApiProperty({ nullable: true, description: 'Estimacion de costo restante, string decimal.' })
  remainingCostEstimate: string | null;

  @ApiProperty({
    description: 'Costo directo actual (gastos vigentes neto+IVA no recuperable + costo laboral historico vigente).',
    example: '35000.00',
  })
  directCost: string;

  @ApiProperty({
    description: 'Utilidad directa actual provisional sobre venta neta (venta neta - costo directo).',
    example: '65000.00',
  })
  currentDirectMarginAmount: string;

  @ApiProperty({
    description: 'Margen directo actual provisional en porcentaje; null si la venta neta es cero.',
    example: '65.00',
    nullable: true,
    type: String,
  })
  currentDirectMarginPct: string | null;
}

export class StatusEventDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ nullable: true, enum: ProjectStatus })
  fromStatus: ProjectStatus | null;

  @ApiProperty({ enum: ProjectStatus })
  toStatus: ProjectStatus;

  @ApiProperty({ nullable: true, type: String })
  reason: string | null;

  @ApiProperty({ format: 'uuid' })
  actorId: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;
}

export class FinancialChangeDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ format: 'uuid' })
  actorId: string;

  @ApiProperty({ format: 'date-time' })
  changedAt: Date;

  @ApiProperty({ description: 'Valores previos de los campos modificados.' })
  before: Record<string, unknown>;

  @ApiProperty({ description: 'Valores nuevos de los campos modificados.' })
  after: Record<string, unknown>;
}

/**
 * Resumen financiero consolidado del proyecto (ADR-05/07). Importes como
 * string decimal; null significa "desconocido", nunca cero implicito.
 */
export class ProjectFinancialSummaryDto {
  @ApiProperty({ format: 'uuid' })
  projectId: string;
  @ApiProperty({ description: 'Venta neta contratada, string decimal.', example: '100000.00' })
  saleAmount: string;
  @ApiProperty({ description: 'IVA de venta, string decimal.', example: '16000.00' })
  saleTax: string;
  @ApiProperty({ description: 'Total contratado (venta neta + IVA), string decimal.', example: '116000.00' })
  saleTotal: string;
  @ApiProperty({ description: 'Cobrado vigente (pagos no anulados), string decimal.', example: '58000.00' })
  collected: string;
  @ApiProperty({ description: 'Saldo pendiente (total - cobrado), string decimal.', example: '58000.00' })
  receivable: string;
  @ApiProperty({ description: 'Costo directo de gastos vigentes (neto + impuesto no recuperable).', example: '30000.00' })
  expenseCost: string;
  @ApiProperty({ description: 'Costo laboral historico vigente de registros de horas.', example: '8000.00' })
  laborCost: string;
  @ApiProperty({ description: 'Costo directo acumulado (gastos + mano de obra).', example: '38000.00' })
  directCost: string;
  @ApiProperty({ nullable: true, description: 'Presupuesto, string decimal.', example: '60000.00' })
  budgetAmount: string | null;
  @ApiProperty({ nullable: true, description: 'Estimacion de costo restante; null si es desconocida.', example: '20000.00' })
  remainingCostEstimate: string | null;
  @ApiProperty({ nullable: true, description: 'Costo proyectado (directo + estimacion restante); null si la estimacion se desconoce.', example: '58000.00' })
  projectedCost: string | null;
  @ApiProperty({ nullable: true, description: 'Margen directo proyectado sobre venta neta; null si se desconoce.', example: '42000.00' })
  projectedMarginAmount: string | null;
  @ApiProperty({ nullable: true, description: 'Margen directo proyectado en porcentaje; null si el denominador es cero.', example: '42.00' })
  projectedMarginPct: string | null;
  @ApiProperty({ nullable: true, description: 'Desviacion presupuestaria proyectada (presupuesto - costo proyectado); positiva es favorable.', example: '2000.00' })
  budgetVariance: string | null;
  @ApiProperty({ enum: ['UNPAID', 'PARTIAL', 'PAID'], description: 'Estado financiero derivado, nunca persistido.' })
  financialStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  @ApiProperty({ description: 'Margen directo acumulado sobre venta neta (costo directo real).', example: '62000.00' })
  currentDirectMarginAmount: string;
  @ApiProperty({ nullable: true, description: 'Margen final del proyecto cerrado; null mientras no este cerrado.' })
  finalMarginAmount: string | null;
}
