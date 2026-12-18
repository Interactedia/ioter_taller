import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import { Permission, roleHasPermission } from '../common/roles';
import {
  CreateWorkerDto,
  CreateWorkerRateDto,
  UpdateWorkerDto,
  WorkerDto,
  WorkerQueryDto,
  WorkerRateDto,
  TimeEntryFinancialDto,
  TimeEntryOperationalDto,
  TimeEntryQueryDto,
  CreateTimeEntryDto,
  VoidTimeEntryDto,
} from './dto/worker.dto';
import { WorkersService } from './workers.service';
import { TimeEntriesService } from './time-entries.service';

@ApiTags('workers')
@ApiBearerAuth()
@Controller('workers')
export class WorkersController {
  constructor(private readonly workers: WorkersService) {}

  @Get()
  @RequirePermissions(Permission.WorkersRead)
  @ApiOperation({
    summary: 'Catalogo de trabajadores (lectura: todos los roles; sin tarifas ni costos).',
  })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: WorkerQueryDto): Promise<ListResponseDto<WorkerDto>> {
    return this.workers.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Post()
  @RequirePermissions(Permission.WorkersWrite)
  @ApiOperation({ summary: 'Crea trabajador (ADMIN y SUPERVISOR); sin cuenta de usuario.' })
  @ApiCreatedResponse({ type: WorkerDto })
  create(@Body() dto: CreateWorkerDto): Promise<WorkerDto> {
    return this.workers.create(dto);
  }

  @Get(':id')
  @RequirePermissions(Permission.WorkersRead)
  @ApiOperation({ summary: 'Detalle de trabajador, sin tarifas.' })
  @ApiOkResponse({ type: WorkerDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<WorkerDto> {
    return this.workers.get(id);
  }

  @Patch(':id')
  @RequirePermissions(Permission.WorkersWrite)
  @ApiOperation({ summary: 'Actualiza trabajador (ADMIN y SUPERVISOR).' })
  @ApiOkResponse({ type: WorkerDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateWorkerDto): Promise<WorkerDto> {
    return this.workers.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions(Permission.WorkersDeactivate)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desactiva trabajador (solo ADMIN); conserva historial de horas y tarifas.' })
  @ApiOkResponse({ type: WorkerDto })
  deactivate(@Param('id', ParseUUIDPipe) id: string): Promise<WorkerDto> {
    return this.workers.deactivate(id);
  }

  @Get(':id/rates')
  @RequirePermissions(Permission.WorkerRatesRead)
  @ApiOperation({ summary: 'Historial de tarifas (solo ADMIN y FINANCE).' })
  @ApiOkResponse({ type: WorkerRateDto, isArray: true })
  listRates(@Param('id', ParseUUIDPipe) id: string): Promise<WorkerRateDto[]> {
    return this.workers.listRates(id);
  }

  @Post(':id/rates')
  @RequirePermissions(Permission.WorkerRatesWrite)
  @ApiOperation({
    summary: 'Inserta tarifa con vigencia (solo ADMIN); sin edicion retrospectiva del historial.',
  })
  @ApiCreatedResponse({ type: WorkerRateDto })
  createRate(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateWorkerRateDto,
  ): Promise<WorkerRateDto> {
    return this.workers.createRate(id, dto);
  }
}

@ApiTags('time-entries')
@ApiBearerAuth()
@Controller()
export class TimeEntriesController {
  constructor(private readonly timeEntries: TimeEntriesService) {}

  @Get('workers/:id/time-entries')
  @RequirePermissions(Permission.TimeEntriesRead)
  @ApiOperation({
    summary: 'Horas del trabajador (todos los roles); proyeccion financiera solo ADMIN y FINANCE.',
  })
  listByWorker(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: TimeEntryQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<{
    items: (TimeEntryOperationalDto | TimeEntryFinancialDto)[];
    page: number;
    limit: number;
    total: number;
    totals: { totalLaborCost?: string; totalMinutes: string; totalHours: string };
  }> {
    return this.timeEntries.listByWorker(id, query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT, request.user!.role);
  }

  @Get('projects/:projectId/time-entries')
  @RequirePermissions(Permission.TimeEntriesRead)
  @ApiOperation({
    summary: 'Horas del proyecto con totales vigentes (todos los roles); financieros solo ADMIN y FINANCE.',
  })
  listByProject(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: TimeEntryQueryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<{
    items: (TimeEntryOperationalDto | TimeEntryFinancialDto)[];
    page: number;
    limit: number;
    total: number;
    totals: { totalLaborCost?: string; totalMinutes: string; totalHours: string };
  }> {
    return this.timeEntries.listByProject(projectId, query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT, request.user!.role);
  }

  @Post('projects/:projectId/time-entries')
  @RequirePermissions(Permission.TimeEntriesWrite)
  @ApiOperation({
    summary:
      'Registra horas trabajadas (ADMIN y SUPERVISOR); idempotente por clientRequestId; tarifa historica y limite diario 1440 min.',
  })
  async create(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTimeEntryDto,
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<TimeEntryOperationalDto | TimeEntryFinancialDto> {
    const financial = roleHasPermission(request.user!.role, Permission.WorkerRatesRead);
    const { entry, replayed } = await this.timeEntries.create(projectId, dto, request.user!.userId, financial);
    response.status(replayed ? HttpStatus.OK : HttpStatus.CREATED);
    return entry;
  }

  @Post('time-entries/:id/void')
  @RequirePermissions(Permission.TimeEntriesVoid)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Anula el registro de tiempo con motivo (solo ADMIN); conserva tarifa y costo historicos.',
  })
  @ApiOkResponse({ type: TimeEntryFinancialDto })
  voidEntry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidTimeEntryDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<TimeEntryFinancialDto> {
    return this.timeEntries.void(id, dto, request.user!.userId);
  }
}
