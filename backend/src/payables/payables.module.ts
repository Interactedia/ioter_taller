import { DocumentsModule } from '../documents/documents.module';
import { GeneralController } from './general.controller';
import { GeneralService } from './general.service';
import { Module } from '@nestjs/common';
import { PayablesController } from './payables.controller';
import { PayablesService } from './payables.service';

@Module({
  imports: [DocumentsModule],
  exports: [PayablesService],
  controllers: [GeneralController, PayablesController],
  providers: [GeneralService, PayablesService],
})
export class PayablesModule {}
