import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { PaginationQueryDto } from '../common/pagination';
import { ReverseInput } from '../treasury-accounts/operations.dto';
import { ApplyPayment, CreatePayable, PayableList, PayableView } from './payables.dto';
import { PayablesService } from './payables.service';

@ApiBearerAuth()
@ApiTags('payables')
@Controller('payables')
export class PayablesController {
  constructor(private readonly service: PayablesService) {}

  @Post()
  @RequirePermissions(Permission.PayablesWrite)
  @ApiCreatedResponse({ type: PayableView })
  create(@Body() dto: CreatePayable, @Req() req: AuthenticatedRequest) {
    return this.service.create(dto, req.user!.userId);
  }

  @Get()
  @RequirePermissions(Permission.PayablesRead)
  @ApiOkResponse({ type: PayableList })
  list(@Query() query: PaginationQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermissions(Permission.PayablesRead)
  @ApiOkResponse({ type: PayableView })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Post(':id/payments')
  @RequirePermissions(Permission.PayablesWrite, Permission.TreasuryMovementsWrite)
  @ApiCreatedResponse({ type: PayableView })
  apply(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ApplyPayment, @Req() req: AuthenticatedRequest) {
    return this.service.post(id, dto, req.user!.userId);
  }

  @Post(':id/payments/:applicationId/reverse')
  @RequirePermissions(Permission.PayablesWrite, Permission.TreasuryMovementsReverse)
  @ApiCreatedResponse({ type: PayableView })
  reverse(@Param('id', ParseUUIDPipe) id: string, @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @Body() dto: ReverseInput, @Req() req: AuthenticatedRequest) {
    return this.service.post(id, dto, req.user!.userId, applicationId.toLowerCase());
  }
}
