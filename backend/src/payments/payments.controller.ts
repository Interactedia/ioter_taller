import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import { Permission } from '../common/roles';
import { CreatePaymentDto, PaymentDto, PaymentQueryDto, VoidPaymentDto } from './dto/payment.dto';
import { PaymentsService } from './payments.service';

@ApiTags('payments')
@ApiBearerAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('projects/:projectId/payments')
  @RequirePermissions(Permission.PaymentsWrite, Permission.TreasuryMovementsWrite)
  @ApiOperation({
    summary: 'Registra anticipo, abono o liquidacion (ADMIN y FINANCE); idempotente por clientRequestId.',
  })
  async create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreatePaymentDto,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<PaymentDto> {
    const { payment, replayed } = await this.payments.create(projectId, dto, request.user!.userId);
    response.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return payment;
  }

  @Get('projects/:projectId/payments')
  @RequirePermissions(Permission.PaymentsRead)
  @ApiOperation({ summary: 'Lista cobros vigentes e historicos con filtros from, to y voided (ADMIN y FINANCE).' })
  @ApiOkResponse({ type: ListResponseDto })
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: PaymentQueryDto & PaginationQueryDto,
  ): Promise<ListResponseDto<PaymentDto>> {
    return this.payments.list(
      projectId,
      { from: query.from, to: query.to, voided: query.voided },
      query.page ?? DEFAULT_PAGE,
      query.limit ?? DEFAULT_LIMIT,
    );
  }

  @Post('payments/:id/void')
  @RequirePermissions(Permission.PaymentsVoid, Permission.TreasuryMovementsReverse)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Anula cobro con motivo obligatorio; conserva el movimiento original (ADMIN y FINANCE).' })
  @ApiOkResponse({ type: PaymentDto })
  void(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidPaymentDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<PaymentDto> {
    return this.payments.void(id, dto.reason, request.user!.userId);
  }
}
