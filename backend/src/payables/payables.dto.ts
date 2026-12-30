import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID, Matches } from 'class-validator';
import { ListResponseDto } from '../common/pagination';
import { MovementInput } from '../treasury-accounts/movements.dto';

export class CreatePayable {
  @ApiProperty({ format: 'uuid' }) @IsUUID() expenseId: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueDate: string;
}

export class ApplyPayment extends MovementInput {
  @ApiProperty({ format: 'uuid' }) @IsUUID() accountId: string;
}

export class ApplicationView {
  @ApiProperty() id: string;
  @ApiProperty() accountId: string;
  @ApiProperty() operationId: string;
  @ApiProperty() amount: string;
  @ApiProperty() occurredOn: string;
  @ApiProperty({type: String, nullable: true}) reversalId: string | null;
}

export class PayableView {
  @ApiProperty() id: string;
  @ApiProperty({type:String,nullable:true}) expenseId: string | null;
  @ApiProperty({type:String,nullable:true}) generalExpenseId: string | null;
  @ApiProperty({type:String,nullable:true}) projectId: string | null;
  @ApiProperty({type: String, nullable: true}) supplierId: string | null;
  @ApiProperty() description: string;
  @ApiProperty() dueDate: string;
  @ApiProperty() total: string;
  @ApiProperty() paid: string;
  @ApiProperty() outstanding: string;
  @ApiProperty() overdue: boolean;
  @ApiProperty({ enum: ['PENDING','PARTIAL','PAID'] }) status: string;
  @ApiProperty({ type: [ApplicationView] }) applications: ApplicationView[];
}

export class PayableList extends ListResponseDto<PayableView> {
  @ApiProperty({type:[PayableView]}) declare items: PayableView[];
}

