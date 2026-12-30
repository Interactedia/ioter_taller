import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags, ApiOkResponse } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission as P } from '../common/roles';
import { PaginationQueryDto } from '../common/pagination';
import { Register, Charge, Statement, Principal, Msi, Created } from './financing.dto';
import { FinancingService } from './financing.service';
@ApiBearerAuth()
@ApiTags('financings')
@Controller('financings')
export class FinancingController {
  constructor(private service: FinancingService) {}
  @Post()
  @RequirePermissions(P.TreasuryAccountsManage)
  @ApiCreatedResponse({ type: Created })
  register(@Body() body: Register, @Req() req: AuthenticatedRequest) {
    return this.service.register(body, req.user!.userId);
  }
  @Get()
  @RequirePermissions(P.TreasuryMovementsRead)
  @ApiOkResponse({ description: 'Financiamientos y deuda vigente por cuenta en MXN' })
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query);
  }
  @Get(':id/entries')
  @RequirePermissions(P.TreasuryMovementsRead, P.PayablesRead, P.ProjectsFinancial)
  @ApiOkResponse({
    description: 'Calendario informativo, cortes y cargos con referencias al gasto y estado del origen',
  })
  entries(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.service.entries(id, query);
  }
  @Post(':id/statements')
  @RequirePermissions(P.TreasuryMovementsWrite, P.PayablesRead, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: Created })
  statements(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Statement,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.add(id.toLowerCase(), body, req.user!.userId);
  }
  @Post(':id/installments')
  @RequirePermissions(P.TreasuryMovementsWrite, P.PayablesRead, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: Created })
  installments(@Param('id', ParseUUIDPipe) id: string, @Body() body: Msi, @Req() req: AuthenticatedRequest) {
    return this.service.add(id.toLowerCase(), body, req.user!.userId);
  }
  @Post(':id/principal')
  @RequirePermissions(P.TreasuryMovementsWrite, P.PayablesRead, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: Created })
  principal(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: Principal,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.add(id.toLowerCase(), body, req.user!.userId);
  }
  @Post(':id/charges')
  @RequirePermissions(P.TreasuryMovementsWrite, P.PayablesRead, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: Created })
  charges(@Param('id', ParseUUIDPipe) id: string, @Body() body: Charge, @Req() req: AuthenticatedRequest) {
    return this.service.add(id.toLowerCase(), body, req.user!.userId);
  }
}
