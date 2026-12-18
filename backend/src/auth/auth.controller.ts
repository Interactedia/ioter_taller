import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { Public, RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { AuthService } from './auth.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { MeDto, SessionDto } from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Iniciar sesion; devuelve token opaco y expiracion.' })
  @ApiOkResponse({ type: SessionDto })
  login(@Body() dto: LoginDto, @Req() request: AuthenticatedRequest): Promise<SessionDto> {
    return this.auth.login(dto, request.ip ?? 'unknown');
  }

  @ApiBearerAuth()
  @RequirePermissions(Permission.AuthSelf)
  @Get('me')
  @ApiOperation({ summary: 'Identidad de la sesion actual.' })
  @ApiOkResponse({ type: MeDto })
  me(@Req() request: AuthenticatedRequest): Promise<MeDto> {
    return this.auth.me(request.user!.userId);
  }

  @ApiBearerAuth()
  @RequirePermissions(Permission.AuthSelf)
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoca la sesion actual.' })
  async logout(@Req() request: AuthenticatedRequest): Promise<void> {
    await this.auth.logout(request.user!.sessionId);
  }

  @ApiBearerAuth()
  @RequirePermissions(Permission.AuthSelf)
  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cambia la contrasena propia; revoca todas las sesiones del usuario.' })
  changePassword(
    @Body() dto: ChangePasswordDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<{ revokedSessions: number }> {
    return this.auth.changePassword(request.user!.userId, dto);
  }
}
