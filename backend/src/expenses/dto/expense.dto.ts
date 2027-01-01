import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn, IsDateString, ValidateIf,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const MONEY_PATTERN = '^\\d+(\\.\\d{1,2})?$';
const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

export class CreateExpenseDto {
  @ApiPropertyOptional({ enum: ['INVOICE','TICKET','NONE'] })
  @ValidateIf((_,v) => v !== undefined)
  @IsIn(['INVOICE','TICKET','NONE'])
  receiptType?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Vencimiento. Genera una obligación si queda saldo.' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(DATE_PATTERN)
  @IsDateString({ strict: true })
  dueDate?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Cuenta de origen del pago.' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  treasuryAccountId?: string;

  @ApiPropertyOptional({ description: 'Abono inicial positivo. Sin importe, paidOn indica pago total.' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{1,12}(\.\d{1,2})?$/)
  initialPayment?: string;

  @ApiProperty({ format: 'uuid', description: 'Clave de idempotencia, unica por tabla de gastos.' })
  @IsUUID()
  clientRequestId: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  categoryId: string;

  @ApiProperty({ maxLength: 500 })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  description: string;

  @ApiProperty({ description: 'Importe neto sin impuesto, string decimal positivo.', example: '10000.00' })
  @Matches(MONEY_PATTERN)
  netAmount: string;

  @ApiProperty({ description: 'Impuesto registrado, string decimal no negativo.', example: '1600.00' })
  @Matches(MONEY_PATTERN)
  taxAmount: string;

  @ApiPropertyOptional({
    description:
      'Impuesto no recuperable, string decimal entre 0 y taxAmount. Solo esta parte entra al costo directo (ADR-07).',
    example: '0.00',
  })
  @IsOptional()
  @Matches(MONEY_PATTERN)
  nonRecoverableTax?: string;

  @ApiProperty({ format: 'date', description: 'Fecha operativa del gasto incurrido; no futura.' })
  @Matches(DATE_PATTERN)
  @IsDateString({ strict: true })
  incurredOn: string;

  @ApiPropertyOptional({ format: 'date', description: 'Fecha del primer pago; no futura ni anterior al gasto.' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(DATE_PATTERN)
  @IsDateString({ strict: true })
  paidOn?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Proveedor activo; opcional.' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Partida del mismo proyecto; opcional.' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reference?: string;
}

export class MarkExpensePaidDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  treasuryAccountId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  clientRequestId?: string;

  @ApiProperty({ format: 'date', description: 'Fecha de pago total del gasto; no futura ni anterior al gasto.' })
  @Matches(DATE_PATTERN)
  @IsDateString({ strict: true })
  paidOn: string;
}

export class VoidExpenseDto {
  @ApiProperty({ maxLength: 500, description: 'Motivo obligatorio de la anulacion.' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  reason: string;
}

export class ExpenseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  itemId: string | null;

  @ApiProperty({ format: 'uuid' })
  categoryId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  supplierId: string | null;

  @ApiProperty()
  description: string;

  @ApiProperty({ description: 'Importe neto sin impuesto.', example: '10000.00' })
  netAmount: string;

  @ApiProperty({ description: 'Impuesto registrado.', example: '1600.00' })
  taxAmount: string;

  @ApiProperty({ description: 'Impuesto recuperable (derivado: taxAmount - nonRecoverableTax).', example: '1600.00' })
  recoverableTax: string;

  @ApiProperty({ description: 'Impuesto no recuperable; unica parte del impuesto dentro del costo directo.', example: '0.00' })
  nonRecoverableTax: string;

  @ApiProperty({ format: 'date' })
  incurredOn: Date;

  @ApiProperty({ format: 'date', nullable: true })
  paidOn: Date | null;

  @ApiProperty({ enum: ['PENDING', 'PARTIAL', 'PAID'] })
  paymentStatus: 'PENDING' | 'PARTIAL' | 'PAID';

  @ApiProperty({ type: String, nullable: true })
  payableId: string | null;

  @ApiProperty() paidAmount: string;
  @ApiProperty() outstanding: string;

  @ApiProperty({ format: 'uuid', nullable: true, description: 'Usuario que registro el pago.' })
  paidRecordedBy: string | null;

  @ApiProperty({ format: 'date-time', nullable: true })
  paidRecordedAt: Date | null;

  @ApiProperty({ nullable: true, type: String })
  reference: string | null;
  @ApiProperty({type:String, nullable:true, enum:['INVOICE','TICKET','NONE']}) receiptType: string | null;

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

/** Totales derivados de gastos vigentes; nunca persistidos (ADR-04). */
export class ExpenseTotalsDto {
  @ApiProperty({ description: 'Suma de importes netos de gastos vigentes.', example: '31000.00' })
  totalNet: string;

  @ApiProperty({ description: 'Suma de impuestos registrados de gastos vigentes.', example: '4960.00' })
  totalTax: string;

  @ApiProperty({ description: 'Suma de impuestos recuperables de gastos vigentes.', example: '4800.00' })
  totalRecoverableTax: string;

  @ApiProperty({ description: 'Suma de impuestos no recuperables de gastos vigentes.', example: '160.00' })
  totalNonRecoverableTax: string;

  @ApiProperty({ description: 'Costo directo reconocido: net_amount + non_recoverable_tax.', example: '30000.00' })
  directCost: string;

  @ApiProperty({ description: 'Total pagado (neto + impuesto) de gastos vigentes marcados como pagados.', example: '29000.00' })
  totalPaid: string;

  @ApiProperty({ description: 'Total pendiente de pago (neto + impuesto) de gastos vigentes sin pago.', example: '5800.00' })
  totalPending: string;
}
