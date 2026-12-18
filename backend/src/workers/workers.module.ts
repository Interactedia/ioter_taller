import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TimeEntriesController, WorkersController } from './workers.controller';
import { TimeEntriesService } from './time-entries.service';
import { WorkersService } from './workers.service';

@Module({
  imports: [PrismaModule],
  controllers: [WorkersController, TimeEntriesController],
  providers: [WorkersService, TimeEntriesService],
  exports: [TimeEntriesService],
})
export class WorkersModule {}
