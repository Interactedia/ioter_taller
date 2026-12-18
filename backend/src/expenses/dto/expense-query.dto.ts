import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, Matches } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

const DATE_PATTERN = '^\\d{4}-\\d{2}-\\d{2}$';

export class ExpenseQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'date', description: 'Desde incurred_on, inclusive.' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  from?: string;

  @ApiPropertyOptional({ format: 'date', description: 'Hasta incurred_on, inclusive.' })
  @IsOptional()
  @Matches(DATE_PATTERN)
  to?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  itemId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Filtra por pagado: true/false.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  paid?: boolean;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Filtra por anulado: true/false.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  voided?: boolean;
}
