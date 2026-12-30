import { RecurrencesController } from './recurrences.controller';
import { RecurrencesService } from './recurrences.service';
import { DocumentsModule } from '../documents/documents.module';
import { GeneralController } from './general.controller';
import { GeneralService } from './general.service';
import { Module } from '@nestjs/common';
import { PayablesController } from './payables.controller';
import { PayablesService } from './payables.service';

@Module({
  imports: [DocumentsModule],
  exports: [PayablesService],
  controllers: [RecurrencesController, GeneralController, PayablesController],
  providers: [RecurrencesService, GeneralService, PayablesService],
})
export class PayablesModule {}
