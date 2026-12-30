import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsUUID } from 'class-validator';

/** DTOs de dashboard (ADR-03/06). Importes como string decimal; null = desconocido. */

export class DashboardOperationsDto {
  @ApiProperty({
    description: 'Conteo de proyectos por estado (todos los estados del enum).',
    example: { DRAFT: 1, ACTIVE: 3, ON_HOLD: 0, DELIVERED: 1, CLOSED: 2, CANCELLED: 0 },
  })
  countsByStatus: Record<ProjectStatus, number>;
  @ApiProperty({ description: 'Proyectos ACTIVE u ON_HOLD con dueDate anterior a hoy (America/Merida).', example: 2 })
  overdueCount: number;
  @ApiProperty({
    description: 'Proyectos ACTIVE u ON_HOLD con entrega desde hoy hasta hoy+7 dias inclusive (America/Merida).',
    example: 1,
  })
  upcomingCount: number;
}

export class DashboardFinanceDto {
  @ApiProperty({ description: 'Proyectos incluidos en la agregacion.', example: 2 })
  projectCount: number;
  @ApiProperty({ description: 'Suma de venta neta contratada.', example: '150000.00' })
  saleAmount: string;
  @ApiProperty({ description: 'Suma de IVA de venta.', example: '24000.00' })
  saleTax: string;
  @ApiProperty({ description: 'Suma de total contratado (venta neta + IVA).', example: '174000.00' })
  saleTotal: string;
  @ApiProperty({ description: 'Suma de cobros vigentes (no anulados).', example: '87000.00' })
  collected: string;
  @ApiProperty({ description: 'Saldo pendiente (total contratado - cobrado).', example: '87000.00' })
  receivable: string;
  @ApiProperty({ description: 'Suma de costo directo (gastos vigentes neto+IVA no recuperable + costo laboral historico).', example: '58000.00' })
  directCost: string;
  @ApiProperty({
    nullable: true,
    description: 'Suma de costo proyectado (directo + estimacion restante); null si falta la estimacion de cualquier proyecto seleccionado.',
    example: '88000.00',
  })
  projectedCost: string | null;
  @ApiProperty({
    nullable: true,
    description: 'Suma de margen directo proyectado sobre venta neta; null si falta la estimacion de cualquier proyecto seleccionado.',
    example: '62000.00',
  })
  projectedMarginAmount: string | null;
  @ApiProperty({ description: 'Proyectos seleccionados sin estimacion de costo restante conocida.', example: 0 })
  missingEstimateCount: number;
}

export class DashboardWorkforceGroupDto {
  @ApiProperty({ format: 'uuid', description: 'Identificador del grupo (trabajador o proyecto).' })
  id: string;
  @ApiProperty({ description: 'Nombre real del trabajador o folio/nombre del proyecto.', example: 'Juan Perez' })
  name: string;
  @ApiProperty({ description: 'Minutos vigentes (no anulados).', example: '480' })
  minutes: string;
  @ApiProperty({ description: 'Horas (minutos / 60, 2 decimales).', example: '8.00' })
  hours: string;
  @ApiProperty({ nullable: true, description: 'Costo laboral historico vigente; solo ADMIN y FINANCE.' })
  laborCost: string | null;
}

export class DashboardWorkforceDto {
  @ApiProperty({ description: 'Minutos vigentes del periodo.', example: '960' })
  minutes: string;
  @ApiProperty({ description: 'Horas del periodo (minutos / 60, 2 decimales).', example: '16.00' })
  hours: string;
  @ApiProperty({ description: 'Registros de horas vigentes (no anulados).', example: 4 })
  totalEntries: number;
  @ApiProperty({ type: [DashboardWorkforceGroupDto], description: 'Distribucion por trabajador.' })
  byWorker: DashboardWorkforceGroupDto[];
  @ApiProperty({ type: [DashboardWorkforceGroupDto], description: 'Distribucion por proyecto.' })
  byProject: DashboardWorkforceGroupDto[];
  @ApiProperty({ nullable: true, description: 'Costo laboral historico del periodo; solo ADMIN y FINANCE; null para otros roles.' })
  laborCost: string | null;
}

export class DashboardWorkforceQueryDto {
  @ApiPropertyOptional({ format: 'date', description: 'Fecha trabajada desde (inclusive), America/Merida.' })
  @IsOptional()
  @IsISO8601()
  from?: string;
  @ApiPropertyOptional({ format: 'date', description: 'Fecha trabajada hasta (inclusive), America/Merida.' })
  @IsOptional()
  @IsISO8601()
  to?: string;
  @ApiPropertyOptional({ enum: ProjectStatus, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsEnum(ProjectStatus, { each: true })
  status?: ProjectStatus[];
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Incluye costo laboral: solo efectivo para ADMIN y FINANCE.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  includeLaborCost?: boolean;
}

export class DashboardFinanceQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @ApiPropertyOptional({
    enum: ProjectStatus,
    isArray: true,
    description: 'Estados a incluir; defecto ACTIVE, ON_HOLD, DELIVERED (ADR-06).',
  })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsEnum(ProjectStatus, { each: true })
  status?: ProjectStatus[];
}

/** Serie por proyecto para las graficas del dashboard (ADR-03: permisos en backend). */
export class DashboardProjectSeriesItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
  @ApiProperty({ description: 'Folio del proyecto.', example: '12' })
  folio: string;
  @ApiProperty({ description: 'Nombre real del proyecto.', example: 'Mobiliario lobby' })
  name: string;
  @ApiProperty({ enum: ProjectStatus })
  status: ProjectStatus;
  @ApiProperty({ description: 'Avance ponderado 0-100 (etapas SKIPPED y partidas canceladas excluidas); null si sin partidas.', nullable: true, example: '45.50' })
  progressPct: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Cobros vigentes (no anulados).', example: '50000.00' })
  collected: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Saldo pendiente: total contratado (venta neta + IVA) - cobros vigentes; null si sin contrato y sin cobros.' })
  receivable: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Venta neta contratada.', example: '100000.00' })
  saleAmount: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Costo directo actual: gastos vigentes neto+IVA no recuperable + laboral.', example: '35000.00' })
  directCost: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Gastos vigentes (neto + IVA no recuperable); solo ADMIN y FINANCE.', example: '27000.00' })
  expenseCost: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Costo laboral historico vigente; solo ADMIN y FINANCE; null para otros roles.' })
  laborCost: string | null;
  @ApiProperty({ description: 'Horas vigentes del proyecto (2 decimales); null si no hay registros.', nullable: true, example: '40.00' })
  hours: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Utilidad proyectada: venta neta - (costo directo + estimacion restante); null si falta estimacion o para roles sin costo.',
  })
  projectedMarginAmount: string | null;
  @ApiProperty({ type: String, nullable: true, description: 'Margen proyectado como porcentaje de venta neta; null si falta estimacion o venta neta es 0.',
  })
  projectedMarginPct: string | null;
  @ApiProperty({ type: Boolean, nullable: true, description: 'Proyeccion conocida: true solo si existe estimacion de costo restante.', example: true })
  estimateKnown: boolean | null;
}

export class DashboardProjectSeriesDto {
  @ApiProperty({ type: [DashboardProjectSeriesItemDto] })
  items: DashboardProjectSeriesItemDto[];
}

export class DashboardProjectSeriesQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;
  @ApiPropertyOptional({
    enum: ProjectStatus,
    isArray: true,
    description: 'Estados a incluir; defecto ACTIVE, ON_HOLD, DELIVERED (ADR-06).',
  })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsEnum(ProjectStatus, { each: true })
  status?: ProjectStatus[];
}
