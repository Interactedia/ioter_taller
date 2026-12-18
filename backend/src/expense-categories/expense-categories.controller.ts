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
} from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto } from '../common/pagination';
import { Permission } from '../common/roles';
import {
  CreateExpenseCategoryDto,
  ExpenseCategoryDto,
  UpdateExpenseCategoryDto,
} from './dto/expense-category.dto';
import { ExpenseCategoryQueryDto } from './dto/expense-category-query.dto';
import { ExpenseCategoriesService } from './expense-categories.service';

@ApiTags('expense-categories')
@ApiBearerAuth()
@RequirePermissions(Permission.ExpenseCategoriesRead)
@Controller('expense-categories')
export class ExpenseCategoriesController {
  constructor(private readonly categories: ExpenseCategoriesService) {}

  @Get()
  @ApiOperation({ summary: 'Catalogo de categorias de gastos (lectura: ADMIN, SUPERVISOR y FINANCE).' })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: ExpenseCategoryQueryDto): Promise<ListResponseDto<ExpenseCategoryDto>> {
    return this.categories.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de categoria de gasto.' })
  @ApiOkResponse({ type: ExpenseCategoryDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ExpenseCategoryDto> {
    return this.categories.get(id);
  }

  @Post()
  @RequirePermissions(Permission.ExpenseCategoriesWrite)
  @ApiOperation({ summary: 'Crea categoria de gasto (solo ADMIN).' })
  @ApiCreatedResponse({ type: ExpenseCategoryDto })
  create(@Body() dto: CreateExpenseCategoryDto): Promise<ExpenseCategoryDto> {
    return this.categories.create(dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.ExpenseCategoriesWrite)
  @ApiOperation({ summary: 'Actualiza categoria de gasto (solo ADMIN).' })
  @ApiOkResponse({ type: ExpenseCategoryDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateExpenseCategoryDto,
  ): Promise<ExpenseCategoryDto> {
    return this.categories.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermissions(Permission.ExpenseCategoriesArchive)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archiva (desactiva) categoria de gasto (solo ADMIN).' })
  @ApiOkResponse({ type: ExpenseCategoryDto })
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<ExpenseCategoryDto> {
    return this.categories.archive(id);
  }
}
