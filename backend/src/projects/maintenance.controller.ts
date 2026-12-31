import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import { Permission as P } from '../common/roles';
import { ArchiveAccountDto } from '../treasury-accounts/treasury-accounts.dto';
import {
  CreateMaintenanceDto, MaintenanceList, MaintenancePeriodList, MaintenanceQuery, MaintenanceView,
} from './maintenance.dto';
import { MaintenanceService } from './maintenance.service';

@ApiTags('maintenance-contracts')
@ApiBearerAuth()
@Controller('maintenance-contracts')
export class MaintenanceController {
  constructor(private readonly service: MaintenanceService) {}

  @Get()
  @RequirePermissions(P.ProjectsFinancial)
  @ApiOkResponse({ type: MaintenanceList })
  list(@Query() query: MaintenanceQuery) {
    return this.service.list(query);
  }

  @Post()
  @RequirePermissions(P.ProjectsCreate, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: MaintenanceView })
  create(@Body() input: CreateMaintenanceDto, @Req() req: AuthenticatedRequest) {
    return this.service.create(input, req.user!.userId);
  }

  @Get(':id/periods')
  @RequirePermissions(P.ProjectsFinancial)
  @ApiOkResponse({ type: MaintenancePeriodList })
  periods(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto) {
    return this.service.periods(id, query);
  }

  @Post(':id/stop')
  @RequirePermissions(P.ProjectsCreate, P.ProjectsFinancial)
  @ApiCreatedResponse({ type: MaintenanceView })
  stop(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ArchiveAccountDto, @Req() req: AuthenticatedRequest) {
    return this.service.stop(id, dto.reason, req.user!.userId);
  }
}
