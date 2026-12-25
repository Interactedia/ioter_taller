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
import { Permission } from '../common/roles';
import { DEFAULT_LIMIT, DEFAULT_PAGE, ListResponseDto, PaginationQueryDto } from '../common/pagination';
import { CreateCustomerDto, CustomerDto, CustomerProjectCountsDto, UpdateCustomerDto } from './dto/customer.dto';
import { CustomerQueryDto } from './dto/customer-query.dto';
import { CustomersService } from './customers.service';

@ApiTags('customers')
@ApiBearerAuth()
@RequirePermissions(Permission.CustomersRead)
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @ApiOperation({ summary: 'Catalogo de clientes (lectura: todos los roles).' })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: CustomerQueryDto): Promise<ListResponseDto<CustomerDto>> {
    return this.customers.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Get('project-counts')
  @ApiOperation({ summary: 'Conteos de proyectos por cliente: total historico, activos y entregados/cerrados.' })
  @ApiOkResponse({ type: [CustomerProjectCountsDto] })
  projectCounts(): Promise<CustomerProjectCountsDto[]> {
    return this.customers.projectCounts();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de cliente.' })
  @ApiOkResponse({ type: CustomerDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<CustomerDto> {
    return this.customers.get(id);
  }

  @Post()
  @RequirePermissions(Permission.CustomersWrite)
  @ApiOperation({ summary: 'Crea cliente (ADMIN y FINANCE).' })
  @ApiCreatedResponse({ type: CustomerDto })
  create(@Body() dto: CreateCustomerDto): Promise<CustomerDto> {
    return this.customers.create(dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.CustomersWrite)
  @ApiOperation({ summary: 'Actualiza cliente (ADMIN y FINANCE).' })
  @ApiOkResponse({ type: CustomerDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCustomerDto): Promise<CustomerDto> {
    return this.customers.update(id, dto);
  }

  @Post(':id/archive')
  @RequirePermissions(Permission.CustomersArchive)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archiva cliente (solo ADMIN); sin eliminacion fisica.' })
  @ApiOkResponse({ type: CustomerDto })
  archive(@Param('id', ParseUUIDPipe) id: string): Promise<CustomerDto> {
    return this.customers.archive(id);
  }
}
