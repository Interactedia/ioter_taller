import {
  Module,
  Controller,
  Get,
  Post,
  Query,
  Body,
  Param,
  ParseUUIDPipe,
  Req,
  Header,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags, ApiProperty, ApiOperation } from '@nestjs/swagger';
import { IsIn, Matches, Length } from 'class-validator';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { PaginationQueryDto } from '../common/pagination';
import { ResultsService } from './results.service';

class QueryDto extends PaginationQueryDto {
  @ApiProperty({ example: '2026-01' }) @Matches(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/) period: string;
}
class ReviewDto {
  @ApiProperty() @IsIn(['REWORK', 'INVALIDATE']) decision: string;
  @ApiProperty() @Length(1, 500) @Matches(/\S/) reason: string;
  @ApiProperty() @Length(1, 200) @Matches(/\S/) reference: string;
}
@Controller('management-results')
@ApiTags('management-results')
@ApiBearerAuth()
class ResultsController {
  constructor(private service: ResultsService) {}
  @Get()
  @RequirePermissions(Permission.ResultsRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'ADMIN. Resultados en MXN, comparación mensual y detalle paginado.' })
  read(@Query() q: QueryDto) {
    return this.service.report(q.period, q.page, q.limit);
  }
  @Post('reopenings/:id/review')
  @RequirePermissions(Permission.ResultsReview)
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({ summary: 'ADMIN. Clasificar una reapertura de producción con evidencia.' })
  review(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReviewDto, @Req() req: AuthenticatedRequest) {
    return this.service.review(id, body, req.user!.userId);
  }
}
@Module({ controllers: [ResultsController], providers: [ResultsService] })
export class ResultsModule {}
