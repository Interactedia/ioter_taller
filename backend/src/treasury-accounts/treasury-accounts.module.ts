import { Module } from '@nestjs/common';
import { TreasuryAccountsController } from './treasury-accounts.controller';
import { TreasuryAccountsService } from './treasury-accounts.service';

@Module({ controllers: [TreasuryAccountsController], providers: [TreasuryAccountsService] })
export class TreasuryAccountsModule {}
