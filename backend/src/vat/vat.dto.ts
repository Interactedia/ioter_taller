import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsString, IsUUID, Length, Matches, Min, ValidateIf } from 'class-validator';
import { PaginationQueryDto } from '../common/pagination';
import { MovementInput } from '../treasury-accounts/movements.dto';

const money = /^\d{1,12}(?:\.\d{1,2})?$/;
const period = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const trim = ({value}: {value:unknown})=>typeof value==='string'?value.trim():value;

export class VatQuery extends PaginationQueryDto {
  @ApiProperty({example:'2026-12'}) @Matches(period) period:string;
  @ApiPropertyOptional({format:'uuid'}) @ValidateIf((_,v)=>v!==undefined) @IsUUID() projectId?:string;
  @ApiPropertyOptional({format:'uuid'}) @ValidateIf((_,v)=>v!==undefined) @IsUUID() supplierId?:string;
}
export class Evidence {
  @ApiProperty() @Transform(trim) @IsString() @Length(1,500) reason:string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1,200) reference:string;
}
export class SaleHistory extends Evidence {
  @ApiProperty() @Matches(money) vatAmount:string;
}
export class ClassifyPurchase extends Evidence {
  @ApiProperty({minimum:0}) @IsInt() @Min(0) revision:number;
  @ApiProperty() @Matches(money) vatAmount:string;
  @ApiProperty() @Matches(money) nonRecoverableVat:string;
  @ApiProperty() @IsBoolean() validated:boolean;
}
export class AdjustmentInput extends Evidence {
  @ApiProperty({format:'uuid'}) @IsUUID() clientRequestId:string;
  @ApiProperty() @Matches(period) period:string;
  @ApiProperty({enum:['IVA_WITHHELD','PRIOR_BALANCE','OTHER']}) @IsIn(['IVA_WITHHELD','PRIOR_BALANCE','OTHER']) kind:string;
  @ApiProperty({description:'Ajuste firmado a la estimación de IVA, no movimiento de efectivo.'}) @Matches(/^-?\d{1,12}(?:\.\d{1,2})?$/) amount:string;
}
export class SettlementInput extends MovementInput {
  @ApiProperty({format:'uuid'}) @IsUUID() accountId:string;
  @ApiProperty() @Matches(period) period:string;
  @ApiProperty() @Transform(trim) @IsString() @Length(1,200) reference:string;
}
export class LinkSettlement extends Evidence {
  @ApiProperty() @Matches(period) period:string;
}
