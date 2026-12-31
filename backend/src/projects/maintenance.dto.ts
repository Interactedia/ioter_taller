import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { ListResponseDto, PaginationQueryDto } from '../common/pagination';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
const money = /^\d{1,12}(?:\.\d{1,2})?$/;

export class CreateMaintenanceDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() clientRequestId: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() customerId: string;
  @ApiProperty({ maxLength: 180 }) @Transform(trim) @IsString() @Length(1, 180) name: string;
  @ApiPropertyOptional({ maxLength: 2000 })
  @ValidateIf((_, v) => v !== undefined) @Transform(trim) @IsString() @MaxLength(2000) description?: string;
  @ApiProperty({ format: 'date' })
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/) @IsDateString({ strict: true }) startsOn: string;
  @ApiProperty({ enum: [1, 2, 3, 12] }) @IsIn([1, 2, 3, 12]) intervalMonths: number;
  @ApiProperty({ example: '5000.00' }) @Matches(money) saleAmount: string;
  @ApiProperty({ example: '800.00' }) @Matches(money) saleTax: string;
}

export class MaintenanceQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @ValidateIf((_, v) => v !== undefined) @IsUUID() customerId?: string;
}

export class MaintenanceView {
  @ApiProperty() id: string;
  @ApiProperty() customerId: string;
  @ApiProperty() name: string;
  @ApiProperty({ type: String, nullable: true }) description: string | null;
  @ApiProperty({ format: 'date' }) startsOn: string;
  @ApiProperty({ type: String, format: 'date', nullable: true }) nextOn: string | null;
  @ApiProperty() intervalMonths: number;
  @ApiProperty() saleAmount: string;
  @ApiProperty() saleTax: string;
  @ApiProperty() createdBy: string;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: Date, nullable: true }) stoppedAt: Date | null;
  @ApiProperty({ type: String, nullable: true }) stoppedBy: string | null;
  @ApiProperty({ type: String, nullable: true }) stopReason: string | null;
}

export class MaintenancePeriodView {
  @ApiProperty() id: string;
  @ApiProperty() contractId: string;
  @ApiProperty({ format: 'date' }) scheduledOn: string;
  @ApiProperty() projectId: string;
  @ApiProperty() folio: string;
  @ApiProperty({ enum: ProjectStatus }) status: ProjectStatus;
  @ApiProperty() createdAt: Date;
}

export class MaintenanceList extends ListResponseDto<MaintenanceView> {
  @ApiProperty({ type: [MaintenanceView] }) declare items: MaintenanceView[];
}
export class MaintenancePeriodList extends ListResponseDto<MaintenancePeriodView> {
  @ApiProperty({ type: [MaintenancePeriodView] }) declare items: MaintenancePeriodView[];
}
