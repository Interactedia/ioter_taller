import { Module } from '@nestjs/common';
import { ProjectsController } from './projects.controller';
import { PaymentsModule } from '../payments/payments.module';
import { ProductionService } from '../production/production.service';
import { ProjectsService } from './projects.service';
@Module({
  imports: [PaymentsModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProductionService],
})
export class ProjectsModule {}
