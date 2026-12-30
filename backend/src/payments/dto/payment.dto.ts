import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { Matches, IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

const MONEY_PATTERN = '^\\d+(\\.\\d{1,2})?$';
const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

export class CreatePaymentDto {
  @ApiPropertyOptional({ format: "uuid", description: "Banco o caja obligatorio desde el corte de tesorería." })
  @IsOptional()
  @IsUUID()
  treasuryAccountId?: string;

  @ApiProperty({ format: 'uuid', description: 'Clave de idempotencia, unica por tabla.' })
  @IsUUID()
  clientRequestId: string;

  @ApiProperty({ description: 'Importe bruto recibido, string decimal positivo con maximo dos decimales.', example: '58000.00' })
  @Matches(MONEY_PATTERN)
  amount: string;

  @ApiProperty({ format: 'date', description: 'Fecha operativa del cobro; no futura.' })
  @Matches(DATE_PATTERN)
  @IsDateString({ strict: true })
  paidOn: string;

  @ApiProperty({ enum: PaymentMethod })
  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  notes?: string;
}

export class VoidPaymentDto {
  @ApiProperty({ maxLength: 500, description: 'Motivo obligatorio de la anulacion.' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class PaymentQueryDto {
  @ApiPropertyOptional({ format: 'date', description: 'Desde paid_on, inclusive.' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Hasta paid_on, inclusive.' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  to?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Filtra por vigencia; ausente incluye todos.' })
  @IsOptional()
  @IsString()
  voided?: string;
}

export class PaymentDto {
  @ApiProperty({ type: String, format: "uuid", nullable: true })
  treasuryOperationId: string | null;

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ description: 'Importe bruto recibido, string decimal.' })
  amount: string;

  @ApiProperty({ format: 'date' })
  paidOn: Date;

  @ApiProperty({ enum: PaymentMethod })
  method: PaymentMethod;

  @ApiProperty({ nullable: true, type: String })
  reference: string | null;

  @ApiProperty({ nullable: true, type: String })
  notes: string | null;

  @ApiProperty({ format: 'uuid' })
  clientRequestId: string;

  @ApiProperty({ format: 'uuid' })
  createdBy: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ nullable: true, format: 'date-time' })
  voidedAt: Date | null;

  @ApiProperty({ nullable: true, format: 'uuid' })
  voidedBy: string | null;

  @ApiProperty({ nullable: true, type: String })
  voidReason: string | null;
}
