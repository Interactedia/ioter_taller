import { ApiProperty } from '@nestjs/swagger';
import { ShareholderKind } from '@prisma/client';
import { IsUUID, IsEnum, Matches, Length, IsString } from 'class-validator';
import { Transform } from 'class-transformer';
import { ArchiveAccountDto } from './treasury-accounts.dto';
import { ReverseInput } from './operations.dto';
export class Participation extends ArchiveAccountDto {
  @ApiProperty({ example: '50.00' })
  @Matches(/^(?:\d{1,2}(?:\.\d{1,2})?|100(?:\.0{1,2})?)$/)
  percentage: string;
}
export class NewShareholder extends Participation {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 120)
  name: string;
}
export class ShareMovement extends ReverseInput {
  @ApiProperty({ enum: ShareholderKind }) @IsEnum(ShareholderKind) kind: ShareholderKind;
  @ApiProperty({ format: 'uuid' }) @IsUUID() accountId: string;
  @ApiProperty({ example: '500.00' }) @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
}
