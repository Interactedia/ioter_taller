import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import {
  CancelItemDto,
  CreateItemDto,
  CreateStageDto,
  CreateTaskDto,
  CreateTemplateDto,
  ItemDto,
  ReopenStageDto,
  ReorderStagesDto,
  ReplaceTemplateStagesDto,
  SetStageProgressDto,
  SetStageStatusDto,
  SetTaskStatusDto,
  StageDto,
  TaskDto,
  TemplateDto,
  UpdateItemDto,
  UpdateStageDto,
  UpdateTaskDto,
  UpdateTemplateDto,
} from './dto/production.dto';
import { ProductionService } from './production.service';

@ApiTags('templates')
@ApiBearerAuth()
@RequirePermissions(Permission.TemplatesRead)
@Controller('templates')
export class TemplatesController {
  constructor(private readonly production: ProductionService) {}

  @Get()
  @ApiOperation({ summary: 'Lista plantillas; solo activas salvo active=false.' })
  @ApiOkResponse({ type: [TemplateDto] })
  list(@Query('q') q?: string, @Query('active') active?: string): Promise<TemplateDto[]> {
    return this.production.listTemplates(q, active !== 'false');
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de plantilla con sus etapas.' })
  @ApiOkResponse({ type: TemplateDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<TemplateDto> {
    return this.production.getTemplate(id);
  }

  @Post()
  @RequirePermissions(Permission.TemplatesWrite)
  @ApiOperation({ summary: 'Crea plantilla reutilizable con etapas y pesos (ADMIN y SUPERVISOR).' })
  @ApiCreatedResponse({ type: TemplateDto })
  create(@Body() dto: CreateTemplateDto): Promise<TemplateDto> {
    return this.production.createTemplate(dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.TemplatesWrite)
  @ApiOperation({ summary: 'Actualiza nombre y descripcion de la plantilla; no altera partidas existentes.' })
  @ApiOkResponse({ type: TemplateDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTemplateDto): Promise<TemplateDto> {
    return this.production.updateTemplate(id, dto);
  }

  @Put(':id/stages')
  @RequirePermissions(Permission.TemplatesWrite)
  @ApiOperation({ summary: 'Reemplaza el conjunto completo de etapas en una transaccion.' })
  @ApiOkResponse({ type: TemplateDto })
  replaceStages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReplaceTemplateStagesDto,
  ): Promise<TemplateDto> {
    return this.production.replaceTemplateStages(id, dto);
  }

  @Post(':id/archive')
  @RequirePermissions(Permission.TemplatesArchive)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archiva plantilla (solo ADMIN); deja de estar disponible para nuevas partidas.' })
  @ApiOkResponse({ type: TemplateDto })
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<TemplateDto> {
    return this.production.archiveTemplate(id);
  }
}

@ApiTags('production')
@ApiBearerAuth()
@RequirePermissions(Permission.ProductionRead)
@Controller()
export class ProductionController {
  constructor(private readonly production: ProductionService) {}

  // ---------- Partidas ----------

  @Get('projects/:projectId/items')
  @ApiOperation({ summary: 'Lista partidas del proyecto con avance ponderado.' })
  @ApiOkResponse({ type: [ItemDto] })
  listItems(@Param('projectId', ParseUUIDPipe) projectId: string): Promise<ItemDto[]> {
    return this.production.listItems(projectId);
  }

  @Post('projects/:projectId/items')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Crea partida; copia etapas si se indica templateId (ADMIN y SUPERVISOR).' })
  @ApiCreatedResponse({ type: ItemDto })
  createItem(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateItemDto,
  ): Promise<ItemDto> {
    return this.production.createItem(projectId, dto);
  }

  @Get('items/:id')
  @ApiOperation({ summary: 'Detalle de partida con avance ponderado.' })
  @ApiOkResponse({ type: ItemDto })
  getItem(@Param('id', ParseUUIDPipe) id: string): Promise<ItemDto> {
    return this.production.getItem(id);
  }

  @Patch('items/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Actualiza nombre, descripcion o peso de la partida.' })
  @ApiOkResponse({ type: ItemDto })
  updateItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateItemDto): Promise<ItemDto> {
    return this.production.updateItem(id, dto);
  }

  @Delete('items/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Elimina partida vacia (sin etapas ni tareas); si tiene registros, cancelar.' })
  @ApiNoContentResponse()
  deleteItem(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.production.deleteItem(id);
  }

  @Post('items/:id/cancel')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancela partida con motivo obligatorio; conserva registros y excluye del avance.' })
  @ApiOkResponse({ type: ItemDto })
  cancelItem(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CancelItemDto): Promise<ItemDto> {
    return this.production.cancelItem(id, dto);
  }

  // ---------- Etapas ----------

  @Get('items/:id/stages')
  @ApiOperation({ summary: 'Lista etapas de la partida ordenadas por posicion.' })
  @ApiOkResponse({ type: [StageDto] })
  listStages(@Param('id', ParseUUIDPipe) id: string): Promise<StageDto[]> {
    return this.production.listStages(id);
  }

  @Post('items/:id/stages')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Agrega etapa a la partida (ADMIN y SUPERVISOR).' })
  @ApiCreatedResponse({ type: StageDto })
  createStage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateStageDto): Promise<StageDto> {
    return this.production.createStage(id, dto);
  }

  @Get('stages/:id')
  @ApiOperation({ summary: 'Detalle de etapa.' })
  @ApiOkResponse({ type: StageDto })
  getStage(@Param('id', ParseUUIDPipe) id: string): Promise<StageDto> {
    return this.production.getStage(id);
  }

  @Patch('stages/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Actualiza campos operativos de la etapa.' })
  @ApiOkResponse({ type: StageDto })
  updateStage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateStageDto): Promise<StageDto> {
    return this.production.updateStage(id, dto);
  }

  @Delete('stages/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Elimina etapa vacia; rechaza etapas con tareas o progreso.' })
  @ApiNoContentResponse()
  deleteStage(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.production.deleteStage(id);
  }

  @Put('items/:id/stages/order')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reordena etapas con el conjunto exacto de IDs.' })
  @ApiOkResponse({ type: [StageDto] })
  reorderStages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReorderStagesDto,
  ): Promise<StageDto[]> {
    return this.production.reorderStages(id, dto);
  }

  @Post('stages/:id/progress')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Registra avance manual 0-100; estado ordinario derivado.' })
  @ApiOkResponse({ type: StageDto })
  setStageProgress(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStageProgressDto): Promise<StageDto> {
    return this.production.setStageProgress(id, dto);
  }

  @Post('stages/:id/status')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Bloquea u omite etapa con motivo; completar exige tareas DONE y fija avance 100.' })
  @ApiOkResponse({ type: StageDto })
  setStageStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetStageStatusDto): Promise<StageDto> {
    return this.production.setStageStatus(id, dto);
  }

  @Post('stages/:id/reopen')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reabre etapa con motivo; COMPLETED/SKIPPED reinician avance a 0.' })
  @ApiOkResponse({ type: StageDto })
  reopenStage(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ReopenStageDto): Promise<StageDto> {
    return this.production.reopenStage(id, dto);
  }

  // ---------- Tareas ----------

  @Get('stages/:id/tasks')
  @ApiOperation({ summary: 'Lista tareas de la etapa.' })
  @ApiOkResponse({ type: [TaskDto] })
  listTasks(@Param('id', ParseUUIDPipe) id: string): Promise<TaskDto[]> {
    return this.production.listTasks(id);
  }

  @Post('stages/:id/tasks')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Crea tarea; rechaza etapas completadas u omitidas.' })
  @ApiCreatedResponse({ type: TaskDto })
  createTask(@Param('id', ParseUUIDPipe) id: string, @Body() dto: CreateTaskDto): Promise<TaskDto> {
    return this.production.createTask(id, dto);
  }

  @Get('tasks/:id')
  @ApiOperation({ summary: 'Detalle de tarea.' })
  @ApiOkResponse({ type: TaskDto })
  getTask(@Param('id', ParseUUIDPipe) id: string): Promise<TaskDto> {
    return this.production.getTask(id);
  }

  @Patch('tasks/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Actualiza campos editables de la tarea.' })
  @ApiOkResponse({ type: TaskDto })
  updateTask(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateTaskDto): Promise<TaskDto> {
    return this.production.updateTask(id, dto);
  }

  @Delete('tasks/:id')
  @RequirePermissions(Permission.ProductionWrite)
  @ApiOperation({ summary: 'Elimina tarea de etapa no completada.' })
  @ApiNoContentResponse()
  deleteTask(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.production.deleteTask(id);
  }

  @Post('tasks/:id/status')
  @RequirePermissions(Permission.ProductionWrite)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cambia estado de tarea; DONE fija completed_at.' })
  @ApiOkResponse({ type: TaskDto })
  setTaskStatus(@Param('id', ParseUUIDPipe) id: string, @Body() dto: SetTaskStatusDto): Promise<TaskDto> {
    return this.production.setTaskStatus(id, dto);
  }
}

