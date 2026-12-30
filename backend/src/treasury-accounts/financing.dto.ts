import { ApiProperty } from '@nestjs/swagger';
import { FinancingKind } from '@prisma/client';
import { IsUUID, IsEnum, Matches, IsDateString, IsInt, Min, Max } from 'class-validator';
const money = /^(0|[1-9]\d{0,11})(\.\d{1,2})?$/;
const date = /^[1-9]\d{3}-\d{2}-\d{2}$/;
export class Register {
  @ApiProperty({ format: 'uuid' }) @IsUUID() accountId: string;
  @ApiProperty({ enum: FinancingKind }) @IsEnum(FinancingKind) kind: FinancingKind;
}
class RequestKey {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientRequestId: string;
}
class Due extends RequestKey {
  @ApiProperty({ format: 'date' }) @Matches(date) @IsDateString({ strict: true }) dueDate: string;
}
export class Principal extends Due {
  @ApiProperty({ example: '2500.00' }) @Matches(money) amount: string;
}
export class Statement extends Due {
  @ApiProperty({ format: 'date' }) @Matches(date) @IsDateString({ strict: true }) cutoff: string;
  @ApiProperty({ example: '300.00' }) @Matches(money) minimum: string;
  @ApiProperty({ example: '3500.00' }) @Matches(money) noInterestPayment: string;
}
export class Msi extends Due {
  @ApiProperty({ format: 'uuid' }) @IsUUID() applicationId: string;
  @ApiProperty({ minimum: 2, maximum: 120 }) @IsInt() @Min(2) @Max(120) months: number;
}
export class Charge extends RequestKey {
  @ApiProperty({ format: 'uuid' }) @IsUUID() payableId: string;
  @ApiProperty({ enum: ['INTEREST', 'FEE'] }) @IsEnum({ INTEREST: 'INTEREST', FEE: 'FEE' }) kind:
    | 'INTEREST'
    | 'FEE';
}
export class Created {
  @ApiProperty() id: string;
}
