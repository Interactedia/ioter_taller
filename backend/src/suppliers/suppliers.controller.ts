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
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import { Permission } from '../common/roles';
import { CreateSupplierDto, SupplierDto, UpdateSupplierDto } from './dto/supplier.dto';
import { SupplierQueryDto } from './dto/supplier-query.dto';
import { SuppliersService } from './suppliers.service';

@ApiTags('suppliers')
@ApiBearerAuth()
@RequirePermissions(Permission.SuppliersRead)
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliers: SuppliersService) {}

  @Get()
  @ApiOperation({ summary: 'Catalogo de proveedores (lectura: ADMIN, SUPERVISOR y FINANCE).' })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: SupplierQueryDto): Promise<ListResponseDto<SupplierDto>> {
    return this.suppliers.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de proveedor.' })
  @ApiOkResponse({ type: SupplierDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<SupplierDto> {
    return this.suppliers.get(id);
  }

  @Post()
  @RequirePermissions(Permission.SuppliersWrite)
  @ApiOperation({ summary: 'Crea proveedor (ADMIN y FINANCE).' })
  @ApiCreatedResponse({ type: SupplierDto })
  create(@Body() dto: CreateSupplierDto): Promise<SupplierDto> {
    return this.suppliers.create(dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.SuppliersWrite)
  @ApiOperation({ summary: 'Actualiza proveedor (ADMIN y FINANCE).' })
  @ApiOkResponse({ type: SupplierDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSupplierDto): Promise<SupplierDto> {
    return this.suppliers.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermissions(Permission.SuppliersArchive)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archiva proveedor (solo ADMIN); sin eliminacion fisica.' })
  @ApiOkResponse({ type: SupplierDto })
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<SupplierDto> {
    return this.suppliers.archive(id);
  }
}
