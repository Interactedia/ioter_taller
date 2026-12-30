import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TreasuryAccountType } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsIn, IsString, Length, Matches, ValidateIf } from 'class-validator';
import { PaginationQueryDto, ListResponseDto } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const limit = /^\d{1,12}(?:\.\d{1,2})?$/;

export class TreasuryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Omitir para incluir todas las cuentas.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(['true', 'false'])
  archived?: string;
}

class LimitDto {
  @ApiPropertyOptional({ type: String, example: '15000.00', description: 'Positivo y obligatorio solo para CARD y CREDIT_LINE.' })
  @ValidateIf((_, value) => value !== undefined)
  @IsString()
  @Matches(limit)
  creditLimit?: string;
}

export class CreateAccountDto extends LimitDto {
  @ApiProperty({ example: 'BANK-01', maxLength: 32 })
  @Transform(trim)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/)
  code: string;

  @ApiProperty({ maxLength: 120 })
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name: string;

  @ApiProperty({ enum: TreasuryAccountType })
  @IsEnum(TreasuryAccountType)
  type: TreasuryAccountType;
}

export class UpdateAccountDto extends LimitDto {
  @ApiPropertyOptional({ maxLength: 120 })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name?: string;
}

export class ArchiveAccountDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @Length(1, 500)
  reason: string;
}

export class AccountDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() code: string;
  @ApiProperty() name: string;
  @ApiProperty({ enum: TreasuryAccountType }) type: TreasuryAccountType;
  @ApiProperty({ enum: ['MXN'] }) currency: string;
  @ApiProperty({ type: String, nullable: true }) creditLimit: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
  @ApiProperty({ format: 'date-time' }) updatedAt: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) archivedAt: string | null;
}

export class AccountListDto extends ListResponseDto<AccountDto> {
  @ApiProperty({ type: [AccountDto] })
  declare items: AccountDto[];
}
