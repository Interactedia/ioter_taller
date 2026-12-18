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
import { CreateUserDto, ResetPasswordDto, UpdateUserDto, UserDto } from './dto/user.dto';
import { UserQueryDto } from './dto/user-query.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@RequirePermissions(Permission.UsersRead)
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Catalogo de usuarios.' })
  @ApiOkResponse({ type: ListResponseDto })
  list(@Query() query: UserQueryDto): Promise<ListResponseDto<UserDto>> {
    return this.users.list(query, query.page ?? DEFAULT_PAGE, query.limit ?? DEFAULT_LIMIT);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Detalle de usuario.' })
  @ApiOkResponse({ type: UserDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<UserDto> {
    return this.users.get(id);
  }

  @Post()
  @RequirePermissions(Permission.UsersWrite)
  @ApiOperation({ summary: 'Crea usuario.' })
  @ApiCreatedResponse({ type: UserDto })
  create(@Body() dto: CreateUserDto): Promise<UserDto> {
    return this.users.create(dto);
  }

  @Patch(':id')
  @RequirePermissions(Permission.UsersWrite)
  @ApiOperation({ summary: 'Actualiza usuario; protege al ultimo administrador activo.' })
  @ApiOkResponse({ type: UserDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateUserDto): Promise<UserDto> {
    return this.users.update(id, dto);
  }

  @Post(':id/deactivate')
  @RequirePermissions(Permission.UsersDeactivate)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desactiva usuario y revoca sus sesiones.' })
  @ApiOkResponse({ type: UserDto })
  deactivate(@Param('id', ParseUUIDPipe) id: string): Promise<UserDto> {
    return this.users.deactivate(id);
  }

  @Post(':id/reset-password')
  @RequirePermissions(Permission.UsersResetPassword)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restablece contrasena y revoca todas las sesiones del usuario.' })
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResetPasswordDto,
  ): Promise<{ revokedSessions: number }> {
    return this.users.resetPassword(id, dto);
  }
}
