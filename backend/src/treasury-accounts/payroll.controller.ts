import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiOkResponse, ApiCreatedResponse } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { Permission as P } from '../common/roles';
import { RequirePermissions } from '../common/decorators';
import { ReverseInput } from './operations.dto';
import { ArchiveAccountDto } from './treasury-accounts.dto';
import { Accrue, PayrollPayment, PayrollQuery, ProductivityQuery } from './payroll.dto';
import { PayrollService } from './payroll.service';
@ApiBearerAuth()
@ApiTags('payroll')
@Controller('payroll')
export class PayrollController {
  constructor(private service: PayrollService) {}
  @Get()
  @RequirePermissions(P.PayrollRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ description: 'Nómina paginada con importe devengado, pagado y pendiente por trabajador' })
  list(@Query() q: PayrollQuery) {
    return this.service.list(q);
  }
  @Get('productivity')
  @RequirePermissions(P.PayrollRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    description:
      'Horas por proyecto, nómina devengada y cobertura por trabajador. Porcentaje nulo si el periodo no es comparable.',
  })
  productivity(@Query() q: ProductivityQuery) {
    return this.service.productivity(q);
  }
  @Get(':id')
  @RequirePermissions(P.PayrollRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ description: 'Devengo, pagos y diferencia con el costo de horas vigentes' })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }
  @Post()
  @RequirePermissions(P.PayrollWrite)
  @ApiCreatedResponse({ description: 'Obligación de nómina sin movimiento de efectivo' })
  create(@Body() input: Accrue, @Req() req: AuthenticatedRequest) {
    return this.service.create(input, req.user!.userId);
  }
  @Post(':id/payments')
  @RequirePermissions(P.PayrollWrite, P.TreasuryMovementsWrite)
  pay(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: PayrollPayment,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.pay(id.toLowerCase(), input, req.user!.userId);
  }
  @Post(':id/payments/:op/reverse')
  @RequirePermissions(P.PayrollWrite, P.TreasuryMovementsReverse)
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('op', ParseUUIDPipe) op: string,
    @Body() input: ReverseInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.pay(id.toLowerCase(), input, req.user!.userId, op.toLowerCase());
  }
  @Post(':id/void')
  @RequirePermissions(P.PayrollWrite)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ArchiveAccountDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancel(id, input.reason, req.user!.userId);
  }
}
