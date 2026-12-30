import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { AccountDto, AccountListDto, ArchiveAccountDto, CreateAccountDto, TreasuryQueryDto, UpdateAccountDto } from './treasury-accounts.dto';
import { TreasuryAccountsService } from './treasury-accounts.service';

@ApiTags('treasury-accounts')
@ApiBearerAuth()
@Controller('treasury/accounts')
export class TreasuryAccountsController {
  constructor(private readonly accounts: TreasuryAccountsService) {}

  @Get()
  @RequirePermissions(Permission.TreasuryAccountsRead)
  @ApiOkResponse({ type: AccountListDto })
  list(@Query() query: TreasuryQueryDto) {
    return this.accounts.list(query);
  }

  @Get(':id')
  @RequirePermissions(Permission.TreasuryAccountsRead)
  @ApiOkResponse({ type: AccountDto })
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.get(id);
  }

  @Post()
  @RequirePermissions(Permission.TreasuryAccountsManage)
  @ApiCreatedResponse({ type: AccountDto })
  create(@Body() dto: CreateAccountDto, @Req() req: AuthenticatedRequest) {
    return this.accounts.create(dto, req.user!.userId);
  }

  @Patch(':id')
  @RequirePermissions(Permission.TreasuryAccountsManage)
  @ApiOkResponse({ type: AccountDto })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateAccountDto, @Req() req: AuthenticatedRequest) {
    return this.accounts.change(id, dto, req.user!.userId);
  }

  @Post(':id/archive')
  @HttpCode(200)
  @RequirePermissions(Permission.TreasuryAccountsManage)
  @ApiOkResponse({ type: AccountDto })
  archive(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ArchiveAccountDto, @Req() req: AuthenticatedRequest) {
    return this.accounts.change(id, {}, req.user!.userId, dto.reason);
  }
}
