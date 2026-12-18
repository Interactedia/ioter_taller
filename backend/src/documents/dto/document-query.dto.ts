import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, MaxLength } from 'class-validator';

export class DocumentQueryDto {
  @ApiProperty({ required: false, enum: ['OPERATIONAL', 'FINANCIAL'], description: 'Solo clasificaciones autorizadas para el rol (ADR-06).' })
  @IsOptional()
  @IsIn(['OPERATIONAL', 'FINANCIAL'])
  classification?: 'OPERATIONAL' | 'FINANCIAL';

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  stageId?: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  paymentId?: string;

  @ApiProperty({ required: false, format: 'uuid' })
  @IsOptional()
  @IsUUID()
  expenseId?: string;
}
