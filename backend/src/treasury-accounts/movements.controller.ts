import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission, roleHasPermission } from '../common/roles';
import { PaginationQueryDto } from '../common/pagination';
import { AccountHistory, MovementInput, MovementView } from './movements.dto';
import { MovementsService } from './movements.service';

@ApiBearerAuth()
@ApiTags('treasury-accounts')
@Controller('treasury/accounts/:id')
export class MovementsController {
  constructor(private readonly service: MovementsService) {}

  @Post('opening')
  @RequirePermissions(Permission.TreasuryOpeningWrite)
  @ApiCreatedResponse({ type: MovementView })
  open(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MovementInput, @Req() req: AuthenticatedRequest) {
    return this.service.post(id, dto, req.user!.userId, true);
  }

  @Post('movements')
  @RequirePermissions(Permission.TreasuryMovementsWrite)
  @ApiCreatedResponse({ type: MovementView })
  post(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MovementInput, @Req() req: AuthenticatedRequest) {
    return this.service.post(id, dto, req.user!.userId, false);
  }

  @Get('movements')
  @RequirePermissions(Permission.TreasuryMovementsRead)
  @ApiOkResponse({ type: AccountHistory })
  history(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationQueryDto, @Req() req: AuthenticatedRequest) {
    return this.service.history(id, query, roleHasPermission(req.user!.role, Permission.ShareholderRead), roleHasPermission(req.user!.role, Permission.PayrollRead));
  }
}

