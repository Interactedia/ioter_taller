import { Body, Controller, Get, Header, HttpCode, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { ForecastQuery, Simulation } from './forecast.dto';
import { ForecastService } from './forecast.service';

@ApiBearerAuth()
@ApiTags('cash-forecast')
@Controller('cash-forecast')
export class ForecastController {
  constructor(private readonly service: ForecastService) {}
  @Get()
  @RequirePermissions(Permission.ForecastRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    description:
      'ADMIN. MXN desde hoy en Mérida, eventos, saldos diarios y semanales, riesgos y reserva mensual.',
  })
  base(@Query() query: ForecastQuery) {
    return this.service.read(query.days);
  }
  @Post('simulate')
  @HttpCode(200)
  @RequirePermissions(Permission.ForecastRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    description: 'ADMIN. Mismo formato que la consulta, con hipótesis temporales sin persistencia.',
  })
  simulate(@Body() input: Simulation) {
    return this.service.read(input.days, input.items);
  }
}
