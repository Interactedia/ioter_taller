import { Controller, Get, HttpCode, HttpStatus, ServiceUnavailableException } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { loadEnv } from '../config/env';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get('live')
  @ApiOperation({ summary: 'Vivacidad del proceso; estado minimo.' })
  @ApiOkResponse({ schema: { example: { status: 'ok' } } })
  live(): { status: string } {
    return { status: 'ok' };
  }

  @Public()
  @Get('ready')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Readiness: dependencias requeridas por la unidad.' })
  @ApiOkResponse({ schema: { example: { status: 'ready', database: 'up' } } })
  async ready(): Promise<{ status: string; database: string; qaEnv: string }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      // Identidad de entorno declarada (QA_ENV) para verificable aislamiento (ADR-12 9.1).
      return { status: 'ready', database: 'up', qaEnv: loadEnv().qaEnv };
    } catch {
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: 'DEPENDENCY_UNAVAILABLE',
        message: 'Dependencia no disponible',
      });
    }
  }
}
