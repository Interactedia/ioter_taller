import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsUUID, Matches, IsDateString, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../common/pagination';
import { ReverseInput } from './operations.dto';
import { ArchiveAccountDto } from './treasury-accounts.dto';
export class PayrollQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() workerId?: string;
}
export class Accrue extends ArchiveAccountDto {
  @ApiProperty() @IsUUID() workerId: string;
  @ApiProperty() @IsUUID() clientRequestId: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  startsOn: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  endsOn: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueDate: string;
  @ApiProperty({ example: '5000.00' }) @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
}
export class PayrollPayment extends ReverseInput {
  @ApiProperty() @IsUUID() accountId: string;
  @ApiProperty({ example: '2500.00' }) @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
}
export class ProductivityQuery extends PayrollQuery {
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to: string;
}
