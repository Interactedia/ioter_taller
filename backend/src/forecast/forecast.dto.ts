import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
  ValidateNested,
  IsObject,
} from 'class-validator';

export class ForecastQuery {
  @ApiPropertyOptional({ enum: [30, 60, 90, 91], default: 91 })
  @ValidateIf((_, v) => v !== undefined)
  @Type(() => Number)
  @IsIn([30, 60, 90, 91])
  days?: number;
}
const kinds = [
  'RESCHEDULE',
  'DEBT',
  'VAT',
  'FUTURE_PAYROLL',
  'PARTNER_IN',
  'PARTNER_OUT',
  'NEW_EXPENSE',
] as const;
export class ScenarioItem {
  @ApiProperty({ enum: [...kinds] }) @IsIn(kinds) kind: (typeof kinds)[number];
  @ApiProperty({ format: 'date' }) @Matches(/^\d{4}-\d\d-\d\d$/) @IsDateString({ strict: true }) date: string;
  @ApiProperty({ example: '1250.00' }) @Matches(/^\d{1,12}(\.\d{1,2})?$/) amount: string;
  @ApiPropertyOptional({ description: 'Event key, debt account UUID or VAT month YYYY-MM' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  source?: string;
}
export class Simulation extends ForecastQuery {
  @ApiProperty({ type: [ScenarioItem] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => ScenarioItem)
  items: ScenarioItem[];
}
