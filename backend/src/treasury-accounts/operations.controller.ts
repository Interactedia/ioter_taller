import { Body, Controller, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { OperationView, ReverseInput, TransferInput } from './operations.dto';
import { OperationsService } from './operations.service';

@ApiBearerAuth()
@ApiTags('treasury')
@Controller('treasury')
export class OperationsController {
  constructor(private readonly operations: OperationsService) {}

  @Post('transfers')
  @RequirePermissions(Permission.TreasuryMovementsWrite)
  @ApiCreatedResponse({ type: OperationView })
  transfer(@Body() input: TransferInput, @Req() req: AuthenticatedRequest) {
    return this.operations.execute(input, req.user!.userId);
  }

  @Post('operations/:id/reverse')
  @RequirePermissions(Permission.TreasuryMovementsReverse)
  @ApiCreatedResponse({ type: OperationView })
  reverse(@Param('id', ParseUUIDPipe) id: string, @Body() input: ReverseInput, @Req() req: AuthenticatedRequest) {
    return this.operations.execute(input, req.user!.userId, id.toLowerCase());
  }
}
