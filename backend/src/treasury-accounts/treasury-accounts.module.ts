import { PayrollController } from './payroll.controller';
import { PayrollService } from './payroll.service';
import { DocumentsModule } from '../documents/documents.module';
import { ShareholderController } from './shareholder.controller';
import { ShareholderService } from './shareholder.service';
import { FinancingController } from './financing.controller';
import { FinancingService } from './financing.service';
import { OperationsController } from './operations.controller';
import { OperationsService } from './operations.service';
import { MovementsController } from './movements.controller';
import { MovementsService } from './movements.service';
import { Module } from '@nestjs/common';
import { TreasuryAccountsController } from './treasury-accounts.controller';
import { TreasuryAccountsService } from './treasury-accounts.service';

@Module({ imports: [DocumentsModule], controllers: [PayrollController, ShareholderController, FinancingController, OperationsController, MovementsController, TreasuryAccountsController], providers: [PayrollService, ShareholderService, FinancingService, OperationsService, MovementsService, TreasuryAccountsService] })
export class TreasuryAccountsModule {}

