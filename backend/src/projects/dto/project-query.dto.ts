import { ApiPropertyOptional } from '@nestjs/swagger';
import { ProjectStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsISO8601, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export class ProjectQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Filtro por nombre o folio.' })
  @IsOptional()
  @IsString()
  @MaxLength(320)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @ApiPropertyOptional({ enum: ProjectStatus, isArray: true })
  @IsOptional()
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  @IsEnum(ProjectStatus, { each: true })
  status?: ProjectStatus[];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  responsibleUserId?: string;

  @ApiPropertyOptional({ description: 'Entrega desde (inclusive), ISO date.' })
  @IsOptional()
  @IsISO8601()
  @Transform(({ value }) => (value === undefined ? value : `${value}T00:00:00.000Z`))
  @Type(() => Date)
  dueFrom?: Date;

  @ApiPropertyOptional({ description: 'Entrega hasta (inclusive), ISO date.' })
  @IsOptional()
  @IsISO8601()
  @Transform(({ value }) => (value === undefined ? value : `${value}T23:59:59.999Z`))
  @Type(() => Date)
  dueTo?: Date;

  @ApiPropertyOptional({ description: 'Filtra por cliente activo (no archivado): true/false.' })
  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : value === true || value === 'true'))
  @IsBoolean()
  customerActive?: boolean;
}
