import { Module } from '@nestjs/common';
import { DocumentsController } from './documents.controller';
import { DocumentsService } from './documents.service';
import { StorageService } from './storage.service';
import { loadEnv } from '../config/env';

@Module({
  controllers: [DocumentsController],
  exports: [StorageService],
  providers: [
    { provide: StorageService, useFactory: () => new StorageService(loadEnv()) },
    DocumentsService,
  ],
})
export class DocumentsModule {}

