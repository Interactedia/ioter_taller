import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsDateString, IsIn, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Prisma } from '@prisma/client';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { AppException } from '../common/errors';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

const origins = ['PROJECT', 'GENERAL'];
class FinancialQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: origins })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(origins)
  source?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  projectId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  generalExpenseId?: string;
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  paymentApplicationId?: string;
  @ApiPropertyOptional({ description: 'Nombre del archivo, proyecto o concepto de gasto general' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(200)
  q?: string;
  @ApiPropertyOptional({ format: 'date', description: 'Fecha de carga inicial en Mérida' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  from?: string;
  @ApiPropertyOptional({ format: 'date', description: 'Fecha de carga final inclusiva en Mérida' })
  @ValidateIf((_, v) => v !== undefined)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  to?: string;
}

class FinancialDocument {
  @ApiProperty() id: string;
  @ApiProperty({ enum: origins }) source: string;
  @ApiProperty() description: string;
  @ApiProperty() originalName: string;
  @ApiProperty() contentType: string;
  @ApiProperty() sizeBytes: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() createdBy: string;
  @ApiProperty({ type: String, nullable: true }) projectId: string | null;
  @ApiProperty({ type: String, nullable: true }) expenseId: string | null;
  @ApiProperty({ type: String, nullable: true }) paymentId: string | null;
  @ApiProperty({ type: String, nullable: true }) generalExpenseId: string | null;
  @ApiProperty({ type: String, nullable: true }) paymentApplicationId: string | null;
  @ApiProperty() voided: boolean;
  @ApiProperty() reversed: boolean;
}
class FinancialPage extends ListResponseDto<FinancialDocument> {
  @ApiProperty({ type: [FinancialDocument] }) declare items: FinancialDocument[];
}

@Injectable()
export class FinancialDocumentsService {
  constructor(private db: PrismaService) {}
  async list({
    page = DEFAULT_PAGE,
    limit = DEFAULT_LIMIT,
    source,
    q,
    projectId,
    generalExpenseId,
    paymentApplicationId,
    from,
    to,
  }: FinancialQuery) {
    if (
      (from && to && from > to) ||
      (projectId && (generalExpenseId || paymentApplicationId || source === 'GENERAL')) ||
      (source === 'PROJECT' && (generalExpenseId || paymentApplicationId))
    ) {
      throw AppException.badRequest('DOCUMENT_FILTER_INVALID', 'Filtros de origen o fechas incompatibles.');
    }
    const filters: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (source) filters.push(Prisma.sql`source=${source}`);
    if (projectId) filters.push(Prisma.sql`"projectId"=${projectId}::uuid`);
    if (generalExpenseId) filters.push(Prisma.sql`"generalExpenseId"=${generalExpenseId}::uuid`);
    if (paymentApplicationId) filters.push(Prisma.sql`"paymentApplicationId"=${paymentApplicationId}::uuid`);
    if (q?.trim())
      filters.push(
        Prisma.sql`(strpos(lower("originalName"),lower(${q.trim()}))>0 OR strpos(lower(description),lower(${q.trim()}))>0)`,
      );
    if (from) filters.push(Prisma.sql`"createdAt">=(${from}::date::timestamp AT TIME ZONE 'America/Merida')`);
    if (to) filters.push(Prisma.sql`"createdAt"<((${to}::date+1)::timestamp AT TIME ZONE 'America/Merida')`);
    const rows = Prisma.sql`FROM (
      SELECT d.id,'PROJECT'::text AS source,p.name AS description,d.original_name AS "originalName",
        d.content_type AS "contentType",d.size_bytes AS "sizeBytes",d.created_at AS "createdAt",d.created_by AS "createdBy",
        d.project_id AS "projectId",d.expense_id AS "expenseId",d.payment_id AS "paymentId",
        NULL::uuid AS "generalExpenseId",NULL::uuid AS "paymentApplicationId",
        (e.voided_at IS NOT NULL OR c.voided_at IS NOT NULL) AS voided,false AS reversed
      FROM documents d JOIN projects p ON p.id=d.project_id
      LEFT JOIN expenses e ON e.id=d.expense_id LEFT JOIN payments c ON c.id=d.payment_id
      WHERE d.classification='FINANCIAL' AND d.status='READY' AND d.deleted_at IS NULL
      UNION ALL
      SELECT r.id,'GENERAL',g.description,r.original_name,r.content_type,r.size_bytes,r.created_at,r.created_by,
        NULL,NULL,NULL,r.general_expense_id,r.payment_application_id,g.voided_at IS NOT NULL,t.id IS NOT NULL
      FROM general_receipts r JOIN general_expenses g ON g.id=r.general_expense_id
      LEFT JOIN payment_applications a ON a.id=r.payment_application_id
      LEFT JOIN treasury_operations t ON t.reversal_of_id=a.operation_id
      WHERE r.status='READY'
    ) AS docs WHERE ${Prisma.join(filters, ' AND ')}`;
    const [items, [{ total }]] = await this.db.$transaction(
      [
        this.db.$queryRaw<
          FinancialDocument[]
        >`SELECT * ${rows} ORDER BY "createdAt" DESC,id,source LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
        this.db.$queryRaw<{ total: number }[]>`SELECT count(*)::int AS total ${rows}`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { items, total, page, limit };
  }
}

@ApiBearerAuth()
@ApiTags('financial-documents')
@Controller('financial-documents')
export class FinancialDocumentsController {
  constructor(private service: FinancialDocumentsService) {}
  @Get()
  @RequirePermissions(Permission.PayablesRead, Permission.ProjectsFinancial)
  @ApiOkResponse({ type: FinancialPage })
  list(@Query() query: FinancialQuery) {
    return this.service.list(query);
  }
}
