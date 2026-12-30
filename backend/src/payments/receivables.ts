import {
  Body,
  Controller,
  Get,
  Header,
  Injectable,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOkResponse, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, Min, Max, IsIn, IsUUID, IsDateString, Matches, ValidateIf } from 'class-validator';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { Permission as P } from '../common/roles';
import { RequirePermissions } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import { AppException } from '../common/errors';
import { ArchiveAccountDto } from '../treasury-accounts/treasury-accounts.dto';

const buckets = ['UNDATED', 'CURRENT', 'D1_30', 'D31_60', 'D61_90', 'D91_PLUS'];
class PortfolioQuery extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID()
  customerId?: string;
  @ApiPropertyOptional({ enum: buckets })
  @ValidateIf((_, v) => v !== undefined)
  @IsIn(buckets)
  bucket?: string;
}
class Term extends ArchiveAccountDto {
  @ApiProperty({ type: String, format: 'date', nullable: true })
  @ValidateIf((_, v) => v !== null)
  @Matches(/^[1-9]\d{3}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  dueDate: string | null;
  @ApiProperty({ minimum: 0 }) @IsInt() @Min(0) @Max(2147483646) revision: number;
}
@Injectable()
export class ReceivablesService {
  constructor(private db: PrismaService) {}
  async list({ customerId, bucket, page = 1, limit = 25 }: PortfolioQuery) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Merida' }).format(new Date());
    const query = Prisma.sql`WITH sales AS (
SELECT p.id AS "projectId",p.folio::text AS folio,p.name AS project,c.id AS "customerId",c.name AS customer,
p.sale_amount+p.sale_tax AS sale,COALESCE((SELECT sum(amount) FROM payments WHERE project_id=p.id AND voided_at IS NULL),0) AS collected,
t.due_date AS "dueDate",coalesce(t.revision,0) AS revision,${today}::date-t.due_date AS age
FROM projects p JOIN customers c ON c.id=p.customer_id
LEFT JOIN LATERAL (SELECT due_date,revision FROM collection_terms WHERE project_id=p.id ORDER BY revision DESC LIMIT 1) t ON true
WHERE p.status IN ('ACTIVE','ON_HOLD','DELIVERED') ${customerId ? Prisma.sql`AND c.id=${customerId}::uuid` : Prisma.empty}
), portfolio AS (
SELECT *,sale-collected AS balance,CASE WHEN age IS NULL THEN 'UNDATED' WHEN age<=0 THEN 'CURRENT' WHEN age<=30 THEN 'D1_30' WHEN age<=60 THEN 'D31_60' WHEN age<=90 THEN 'D61_90' ELSE 'D91_PLUS' END AS bucket
FROM sales WHERE sale>collected
), selected AS (SELECT * FROM portfolio ${bucket ? Prisma.sql`WHERE bucket=${bucket}` : Prisma.empty})`;
    const [items, [totals]] = await this.db.$transaction(
      [
        this.db
          .$queryRaw`${query} SELECT "projectId",folio,project,"customerId",customer,revision,"dueDate"::text AS "dueDate",bucket,CASE WHEN age IS NOT NULL THEN greatest(0,age) END AS "daysOverdue",sale::text,collected::numeric(24,2)::text,balance::text FROM selected ORDER BY "dueDate" ASC NULLS LAST,"projectId" LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
        this.db.$queryRaw<
          { total: number; outstanding: string; overdue: string; undated: string }[]
        >`${query} SELECT count(*)::int AS total,coalesce(sum(balance),0.00)::text AS outstanding,coalesce(sum(balance) FILTER(WHERE age>0),0.00)::text AS overdue,coalesce(sum(balance) FILTER(WHERE age IS NULL),0.00)::text AS undated FROM selected`,
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return { today, page, limit, ...totals, items };
  }
  async set(projectId: string, input: Term, actorId: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM projects WHERE id=${projectId}::uuid FOR UPDATE`;
      const p = await tx.project.findUnique({
        where: { id: projectId },
        include: { collectionTerms: { orderBy: { revision: 'desc' }, take: 1 } },
      });
      if (!p) throw AppException.notFound();
      const paid = (
        await tx.payment.aggregate({ where: { projectId, voidedAt: null }, _sum: { amount: true } })
      )._sum.amount;
      if (
        !['ACTIVE', 'ON_HOLD', 'DELIVERED'].includes(p.status) ||
        p.saleAmount.plus(p.saleTax).lte(paid ?? 0)
      )
        throw AppException.conflict('NO_RECEIVABLE', 'El proyecto no tiene saldo activo.');
      const prior = p.collectionTerms[0];
      if ((prior?.revision ?? 0) !== input.revision)
        throw AppException.conflict('TERM_CHANGED', 'Actualiza la cartera antes de editar.');
      if ((prior?.dueDate?.toISOString().slice(0, 10) ?? null) === input.dueDate)
        throw AppException.badRequest('TERM_UNCHANGED', 'La fecha no cambió.');
      return tx.collectionTerm.create({
        data: {
          projectId,
          actorId,
          dueDate: input.dueDate ? new Date(input.dueDate) : null,
          reason: input.reason,
          revision: input.revision + 1,
        },
        select: { id: true, revision: true },
      });
    });
  }
}
@ApiTags('receivables')
@ApiBearerAuth()
@Controller('receivables')
export class ReceivablesController {
  constructor(private service: ReceivablesService) {}
  @Get()
  @RequirePermissions(P.PaymentsRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    description: 'Saldos pendientes por proyecto y totales filtrados en MXN, al día de Mérida',
  })
  list(@Query() q: PortfolioQuery) {
    return this.service.list(q);
  }
  @Post(':projectId/terms')
  @RequirePermissions(P.PaymentsWrite)
  set(@Param('projectId', ParseUUIDPipe) id: string, @Body() input: Term, @Req() req: AuthenticatedRequest) {
    return this.service.set(id, input, req.user!.userId);
  }
}
