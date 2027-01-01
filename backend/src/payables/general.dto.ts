import { ApiProperty } from '@nestjs/swagger';
import { ListResponseDto } from '../common/pagination';
import { PayableView } from './payables.dto';
import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { IsDateString, Matches, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../common/pagination';
import { CreateExpenseDto } from '../expenses/dto/expense.dto';

export class GeneralInput extends OmitType(CreateExpenseDto, ['itemId'] as const) {}

export class GeneralQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'date' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;

  @ApiPropertyOptional({ format: 'date' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;
}

export class ReceiptId {
  @ApiProperty({ format: 'uuid' }) id: string;
}

class ReceiptSummary extends ReceiptId {
  @ApiProperty({ type: String, nullable: true }) paymentApplicationId: string | null;
  @ApiProperty() originalName: string;
  @ApiProperty() sizeBytes: number;
  @ApiProperty() contentType: string;
  @ApiProperty() createdBy: string;
  @ApiProperty() createdAt: Date;
}

export class GeneralView {
  @ApiProperty() id: string;
  @ApiProperty() categoryId: string;
  @ApiProperty({ type: String, nullable: true }) supplierId: string | null;
  @ApiProperty({ type: String, nullable: true }) reference: string | null;
  @ApiProperty({type:String, nullable:true, enum:['INVOICE','TICKET','NONE']}) receiptType: string | null;
  @ApiProperty() description: string;
  @ApiProperty() netAmount: string;
  @ApiProperty() taxAmount: string;
  @ApiProperty() nonRecoverableTax: string;
  @ApiProperty() operatingCost: string;
  @ApiProperty({ format: 'date' }) incurredOn: string;
  @ApiProperty() createdBy: string;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: Date, nullable: true }) voidedAt: Date | null;
  @ApiProperty({ type: String, nullable: true }) voidedBy: string | null;
  @ApiProperty({ type: String, nullable: true }) voidReason: string | null;
  @ApiProperty({ type: PayableView, nullable: true }) payable: PayableView | null;
  @ApiProperty({ type: [ReceiptSummary] }) receipts: ReceiptSummary[];
}

export class GeneralList extends ListResponseDto<GeneralView> {
  @ApiProperty({ type: [GeneralView] }) declare items: GeneralView[];
}
