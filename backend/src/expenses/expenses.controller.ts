import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { Permission } from '../common/roles';
import {
  CreateExpenseDto,
  ExpenseDto,
  ExpenseTotalsDto,
  MarkExpensePaidDto,
  VoidExpenseDto,
} from './dto/expense.dto';
import { ExpenseQueryDto } from './dto/expense-query.dto';
import { ExpensesService } from './expenses.service';

export class ExpenseListResponseDto {
  @ApiProperty({ isArray: true, type: ExpenseDto })
  items: ExpenseDto[];

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 25 })
  limit: number;

  @ApiProperty({ example: 0 })
  total: number;

  @ApiProperty({ type: ExpenseTotalsDto, description: 'Totales de gastos vigentes del proyecto.' })
  totals: ExpenseTotalsDto;
}

@ApiTags('expenses')
@ApiBearerAuth()
@Controller()
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('projects/:projectId/expenses')
  @RequirePermissions(Permission.ExpensesRead)
  @ApiOperation({
    summary: 'Lista gastos del proyecto con totales de gastos vigentes (ADMIN y FINANCE).',
  })
  @ApiOkResponse({ type: ExpenseListResponseDto })
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: ExpenseQueryDto,
  ): Promise<ExpenseListResponseDto> {
    return this.expenses.list(projectId, query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Post('projects/:projectId/expenses')
  @RequirePermissions(Permission.ExpensesWrite)
  @ApiOperation({
    summary: 'Registra costo incurrido por proyecto; idempotente por clientRequestId (ADMIN, SUPERVISOR y FINANCE).',
  })
  async create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateExpenseDto,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ExpenseDto> {
    const { expense, replayed } = await this.expenses.create(projectId, dto, request.user!.userId, request.user!.role);
    response.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return expense;
  }

  @Get('expenses/:id')
  @ApiOperation({
    summary: 'Detalle de gasto (ADMIN y FINANCE; SUPERVISOR solo el registro propio).',
  })
  @ApiOkResponse({ type: ExpenseDto })
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<ExpenseDto> {
    return this.expenses.get(id, request.user!.userId, request.user!.role);
  }

  @Post('expenses/:id/mark-paid')
  @RequirePermissions(Permission.ExpensesPay, Permission.PayablesWrite, Permission.TreasuryMovementsWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registra el pago total del gasto (ADMIN y FINANCE); no modifica importes ni duplica costo.',
  })
  @ApiOkResponse({ type: ExpenseDto })
  markPaid(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MarkExpensePaidDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<ExpenseDto> {
    return this.expenses.markPaid(id, dto, request.user!.userId);
  }

  @Post('expenses/:id/void')
  @RequirePermissions(Permission.ExpensesVoid)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Anula el gasto con motivo (ADMIN y FINANCE); conserva el registro original.',
  })
  @ApiOkResponse({ type: ExpenseDto })
  voidExpense(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidExpenseDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<ExpenseDto> {
    return this.expenses.void(id, dto, request.user!.userId);
  }
}
