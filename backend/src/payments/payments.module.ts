import { ReceivablesController, ReceivablesService } from './receivables';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';

@Module({
  imports: [PrismaModule],
  controllers: [ReceivablesController, PaymentsController],
  providers: [ReceivablesService, PaymentsService],
  exports: [PaymentsService],
})
export class PaymentsModule {}

