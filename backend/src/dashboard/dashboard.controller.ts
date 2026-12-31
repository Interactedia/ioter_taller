import {ExecutiveService,ExecutiveQuery} from './executive.service';
import {Header} from '@nestjs/common';
import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import {
  DashboardFinanceDto,
  DashboardFinanceQueryDto,
  DashboardOperationsDto,
  DashboardProjectSeriesDto,
  DashboardProjectSeriesQueryDto,
  DashboardWorkforceDto,
  DashboardWorkforceQueryDto,
} from './dto/dashboard.dto';
import { DashboardService } from './dashboard.service';

@ApiTags('dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService, private readonly executive:ExecutiveService) {}
  @Get('executive') @RequirePermissions(Permission.ExecutiveRead) @Header('Cache-Control','private, no-store')
  @ApiOperation({summary:'ADMIN. Liquidez actual, proyección de 91 días y resultados del mes seleccionado.'})
  overview(@Query() q:ExecutiveQuery){return this.executive.read(q.period)}

  @Get('operations')
  @RequirePermissions(Permission.DashboardOperationsRead)
  @ApiOperation({ summary: 'Indicadores operativos: conteos por estado, atrasos y proximas entregas (todos los roles).' })
  @ApiOkResponse({ type: DashboardOperationsDto })
  operations(): Promise<DashboardOperationsDto> {
    return this.dashboard.operations();
  }

  @Get('finance')
  @RequirePermissions(Permission.DashboardFinanceRead)
  @ApiOperation({
    summary:
      'Indicadores financieros agregados (ADMIN y FINANCE); proyeccion null si falta la estimacion de cualquier proyecto seleccionado.',
  })
  @ApiOkResponse({ type: DashboardFinanceDto })
  finance(@Query() query: DashboardFinanceQueryDto): Promise<DashboardFinanceDto> {
    return this.dashboard.finance(query);
  }

  @Get('workforce')
  @RequirePermissions(Permission.DashboardOperationsRead)
  @ApiOperation({
    summary:
      'Horas vigentes por trabajador y proyecto; costo laboral solo ADMIN y FINANCE (WorkersRatesRead), nunca otros roles.',
  })
  @ApiOkResponse({ type: DashboardWorkforceDto })
  workforce(@Query() query: DashboardWorkforceQueryDto, @Req() request: AuthenticatedRequest): Promise<DashboardWorkforceDto> {
    return this.dashboard.workforce(query, request.user!.role);
  }

  @Get('project-series')
  @RequirePermissions(Permission.DashboardOperationsRead)
  @ApiOperation({
    summary:
      'Serie por proyecto para graficas: avance, cobrado, venta, costo directo y horas; campos monetarios solo ADMIN y FINANCE.',
  })
  @ApiOkResponse({ type: DashboardProjectSeriesDto })
  projectSeries(@Query() query: DashboardProjectSeriesQueryDto, @Req() request: AuthenticatedRequest): Promise<DashboardProjectSeriesDto> {
    return this.dashboard.projectSeries(query, request.user!.role);
  }
}
