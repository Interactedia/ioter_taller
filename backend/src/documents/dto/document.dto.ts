import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class DocumentDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  projectId: string;

  @ApiProperty({ format: 'uuid', nullable: true })
  itemId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  stageId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  paymentId: string | null;

  @ApiProperty({ format: 'uuid', nullable: true })
  expenseId: string | null;

  @ApiProperty({ enum: ['OPERATIONAL', 'FINANCIAL'] })
  classification: 'OPERATIONAL' | 'FINANCIAL';

  @ApiProperty()
  originalName: string;

  @ApiProperty({ enum: ['READY', 'PENDING_DELETE'] })
  status: 'READY' | 'PENDING_DELETE';

  @ApiProperty({ format: 'uuid' })
  createdBy: string;

  @ApiProperty({ format: 'date-time' })
  createdAt: Date;

  @ApiProperty({ nullable: true, format: 'date-time' })
  deletedAt: Date | null;

  @ApiProperty({ nullable: true, format: 'uuid' })
  deletedBy: string | null;

  @ApiProperty({ nullable: true })
  deleteReason: string | null;
}

export class UploadDocumentDto {
  @ApiProperty({ enum: ['OPERATIONAL', 'FINANCIAL'], description: 'Clasificacion documental (ADR-03).' })
  @IsIn(['OPERATIONAL', 'FINANCIAL'])
  classification: 'OPERATIONAL' | 'FINANCIAL';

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

export class DeleteDocumentDto {
  @ApiProperty({ description: 'Motivo de la baja trazable (ADR-06).' })
  @IsString()
  @MaxLength(500)
  reason: string;
}

export class DocumentListResponseDto {
  @ApiProperty({ isArray: true, type: DocumentDto })
  items: DocumentDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 25 })
  limit: number;

  @ApiProperty({ example: 0 })
  total: number;
}
