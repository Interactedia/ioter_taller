import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { GeneralInput } from './general.dto';
import { PaginationQueryDto, ListResponseDto } from '../common/pagination';

export class Amounts extends PickType(GeneralInput, [
  'netAmount',
  'taxAmount',
  'nonRecoverableTax',
] as const) {}

export class RecurrenceInput extends PickType(GeneralInput, [
  'categoryId',
  'supplierId',
  'description',
  'clientRequestId',
] as const) {
  @ApiProperty({ format: 'date', description: 'Primera fecha de generación, inclusive' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn: string;

  @ApiProperty({ enum: [1, 2, 3, 12] })
  @IsIn([1, 2, 3, 12])
  intervalMonths: number;

  @ApiProperty({ minimum: 0, maximum: 365, description: 'Días naturales hasta el vencimiento' })
  @IsInt()
  @Min(0)
  @Max(365)
  dueDays: number;

  @ApiPropertyOptional({
    type: Amounts,
    description: 'Omitir para solicitar confirmación de importes cada periodo',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => Amounts)
  fixed?: Amounts;
}

export class OccurrenceQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  recurringExpenseId?: string;

  @ApiPropertyOptional({ enum: ['WAITING', 'GENERATED', 'VOID'] })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(['WAITING', 'GENERATED', 'VOID'])
  status?: string;
}

export class RecurrenceView {
  @ApiProperty() id: string;
  @ApiProperty() categoryId: string;
  @ApiProperty({ type: String, nullable: true }) supplierId: string | null;
  @ApiProperty() description: string;
  @ApiProperty({ format: 'date' }) startsOn: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) nextOn: string | null;
  @ApiProperty() intervalMonths: number;
  @ApiProperty() dueDays: number;
  @ApiProperty({ type: Amounts, nullable: true }) fixed: Amounts | null;
  @ApiProperty() createdBy: string;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: Date, nullable: true }) stoppedAt: Date | null;
  @ApiProperty({ type: String, nullable: true }) stoppedBy: string | null;
  @ApiProperty({ type: String, nullable: true }) stopReason: string | null;
}

export class Confirmation {
  @ApiProperty() id: string;
  @ApiProperty() generalExpenseId: string;
}

export class OccurrenceView {
  @ApiProperty() id: string;
  @ApiProperty() recurringExpenseId: string;
  @ApiProperty() description: string;
  @ApiProperty({ format: 'date' }) scheduledOn: string;
  @ApiProperty({ format: 'date' }) dueDate: string;
  @ApiProperty({ enum: ['WAITING', 'GENERATED', 'VOID'] }) status: string;
  @ApiProperty({ type: String, nullable: true }) generalExpenseId: string | null;
  @ApiProperty({ type: Date, nullable: true }) confirmedAt: Date | null;
  @ApiProperty({ type: String, nullable: true }) confirmedBy: string | null;
  @ApiProperty() createdAt: Date;
}

export class RecurrenceList extends ListResponseDto<RecurrenceView> {
  @ApiProperty({ type: [RecurrenceView] }) declare items: RecurrenceView[];
}
export class OccurrenceList extends ListResponseDto<OccurrenceView> {
  @ApiProperty({ type: [OccurrenceView] }) declare items: OccurrenceView[];
}
