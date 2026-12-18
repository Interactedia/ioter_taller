import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import {
  CreateProjectDto,
  FinancialChangeDto,
  ProjectFinancialDto,
  ProjectFinancialSummaryDto,
  ProjectOperationalDto,
  StatusEventDto,
  TransitionProjectDto,
  UpdateProjectFinancialDto,
  UpdateProjectOperationalDto,
} from './dto/project.dto';
import { ProjectQueryDto } from './dto/project-query.dto';
import { ProjectsService } from './projects.service';

@ApiTags('projects')
@ApiBearerAuth()
@RequirePermissions(Permission.ProjectsRead)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  @ApiOperation({ summary: 'Listado de proyectos; proyeccion operativa o financiera segun rol.' })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: ProjectQueryDto, @Req() request: AuthenticatedRequest) {
    return this.projects.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT, request.user!.role);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Expediente del proyecto; sin importes para SUPERVISOR/VIEWER.' })
  @ApiOkResponse({ type: ProjectOperationalDto })
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    return this.projects.get(id, request.user!.role);
  }

  @Get(':id/financial-summary')
  @RequirePermissions(Permission.ProjectsFinancial)
  @ApiOperation({
    summary: 'Resumen financiero consolidado del proyecto (ADMIN y FINANCE); null en estimaciones desconocidas.',
  })
  @ApiOkResponse({ type: ProjectFinancialSummaryDto })
  financialSummary(@Param('id', ParseUUIDPipe) id: string): Promise<ProjectFinancialSummaryDto> {
    return this.projects.financialSummary(id);
  }

  @Post()
  @RequirePermissions(Permission.ProjectsCreate)
  @ApiOperation({ summary: 'Crea pedido (ADMIN y FINANCE); folio por secuencia de PostgreSQL.' })
  @ApiCreatedResponse({ type: ProjectFinancialDto })
  create(@Body() dto: CreateProjectDto, @Req() request: AuthenticatedRequest): Promise<ProjectFinancialDto> {
    return this.projects.create(dto, request.user!.userId);
  }

  @Patch(':id')
  @RequirePermissions(Permission.ProjectsWriteOperational)
  @ApiOperation({ summary: 'Actualiza solo campos operativos (ADMIN y SUPERVISOR).' })
  @ApiOkResponse({ type: ProjectOperationalDto })
  updateOperational(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectOperationalDto,
  ): Promise<ProjectOperationalDto> {
    return this.projects.updateOperational(id, dto);
  }

  @Patch(':id/financial')
  @RequirePermissions(Permission.ProjectsFinancial)
  @ApiOperation({
    summary:
      'Actualiza precio, IVA, presupuesto y estimacion (ADMIN y FINANCE); audita. En DELIVERED solo admite la estimacion de costo restante (D-U07-01).',
  })
  @ApiOkResponse({ type: ProjectFinancialDto })
  updateFinancial(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectFinancialDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<ProjectFinancialDto> {
    return this.projects.updateFinancial(id, dto, request.user!.userId);
  }

  @Post(':id/transition')
  @RequirePermissions(Permission.ProjectsTransition)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Transicion de estado segun matriz ADR-07; cancelacion, cierre y reapertura solo ADMIN. DELIVERED->ACTIVE exige ADMIN y motivo obligatorio (D-U07-02).',
  })
  @ApiOkResponse({ type: ProjectOperationalDto })
  transition(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionProjectDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<ProjectOperationalDto> {
    return this.projects.transition(id, dto, request.user!.userId, request.user!.role);
  }

  @Get(':id/status-events')
  @RequirePermissions(Permission.ProjectsTransition)
  @ApiOperation({ summary: 'Historial de estados (ADMIN, SUPERVISOR, FINANCE); sin datos financieros.' })
  @ApiOkResponse({ type: [StatusEventDto] })
  statusEvents(@Param('id', ParseUUIDPipe) id: string): Promise<StatusEventDto[]> {
    return this.projects.statusEvents(id);
  }

  @Get(':id/financial-changes')
  @RequirePermissions(Permission.ProjectsFinancial)
  @ApiOperation({ summary: 'Historial financiero (solo ADMIN y FINANCE).' })
  @ApiOkResponse({ type: [FinancialChangeDto] })
  financialChanges(@Param('id', ParseUUIDPipe) id: string): Promise<FinancialChangeDto[]> {
    return this.projects.financialChanges(id);
  }
}
