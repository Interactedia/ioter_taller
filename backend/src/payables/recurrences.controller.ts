import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import { Confirmation, RecurrenceList, RecurrenceView, OccurrenceList } from './recurrences.dto';
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission as P } from '../common/roles';
import { PaginationQueryDto } from '../common/pagination';
import { ArchiveAccountDto } from '../treasury-accounts/treasury-accounts.dto';
import { Amounts, OccurrenceQuery, RecurrenceInput } from './recurrences.dto';
import { RecurrencesService } from './recurrences.service';

@ApiBearerAuth()
@ApiTags('recurring-expenses')
@Controller('recurring-expenses')
export class RecurrencesController {
  constructor(private service: RecurrencesService) {}

  @Post()
  @ApiCreatedResponse({ type: RecurrenceView })
  @RequirePermissions(P.PayablesWrite)
  create(@Body() input: RecurrenceInput, @Req() req: AuthenticatedRequest) {
    return this.service.create(input, req.user!.userId);
  }

  @Get()
  @ApiOkResponse({ type: RecurrenceList })
  @RequirePermissions(P.PayablesRead)
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query);
  }

  @Post(':id/stop')
  @ApiCreatedResponse({ type: RecurrenceView })
  @RequirePermissions(P.PayablesWrite)
  stop(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ArchiveAccountDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.stop(id, dto.reason, req.user!.userId);
  }

  @Get('occurrences')
  @ApiOkResponse({ type: OccurrenceList })
  @RequirePermissions(P.PayablesRead)
  occurrences(@Query() query: OccurrenceQuery) {
    return this.service.occurrences(query);
  }

  @Post('occurrences/:id/confirm')
  @ApiCreatedResponse({ type: Confirmation })
  @RequirePermissions(P.PayablesWrite)
  confirm(@Param('id', ParseUUIDPipe) id: string, @Body() dto: Amounts, @Req() req: AuthenticatedRequest) {
    return this.service.confirm(id, dto, req.user!.userId);
  }
}
