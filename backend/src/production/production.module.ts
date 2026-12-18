import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductionController, TemplatesController } from './production.controller';
import { ProductionService } from './production.service';

@Module({
  imports: [PrismaModule],
  controllers: [TemplatesController, ProductionController],
  providers: [ProductionService],
  exports: [ProductionService],
})
export class ProductionModule {}
