import { MovementsController } from './movements.controller';
import { MovementsService } from './movements.service';
import { Module } from '@nestjs/common';
import { TreasuryAccountsController } from './treasury-accounts.controller';
import { TreasuryAccountsService } from './treasury-accounts.service';

@Module({ controllers: [MovementsController, TreasuryAccountsController], providers: [MovementsService, TreasuryAccountsService] })
export class TreasuryAccountsModule {}
