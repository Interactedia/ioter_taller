import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { DEFAULT_LIMIT, DEFAULT_PAGE, PaginationQueryDto } from '../common/pagination';
import { Permission } from '../common/roles';
import { DocumentQueryDto } from './dto/document-query.dto';
import { DeleteDocumentDto, DocumentDto, DocumentListResponseDto, UploadDocumentDto } from './dto/document.dto';
import { DocumentsService } from './documents.service';

const MAX_FILE_BYTES = 25 * 1024 * 1024;

@ApiTags('documents')
@ApiBearerAuth()
@Controller()
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get('projects/:projectId/documents')
  @RequirePermissions(Permission.ProjectsRead)
  @ApiOperation({ summary: 'Lista exclusivamente los documentos autorizados para el rol (ADR-06).' })
  @ApiOkResponse({ type: DocumentListResponseDto })
  list(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: DocumentQueryDto & PaginationQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.documents.list(
      projectId,
      query,
      query.page ?? DEFAULT_PAGE,
      query.limit ?? DEFAULT_LIMIT,
      request.user!,
    );
  }

  @Post('projects/:projectId/documents')
  @RequirePermissions(Permission.ExpensesWrite)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary', description: 'PDF, JPEG, PNG o WebP, o XML CFDI para gastos; maximo 25 MiB.' },
        classification: { type: 'string', enum: ['OPERATIONAL', 'FINANCIAL'] },
        itemId: { type: 'string', format: 'uuid', nullable: true },
        stageId: { type: 'string', format: 'uuid', nullable: true },
        paymentId: { type: 'string', format: 'uuid', nullable: true },
        expenseId: { type: 'string', format: 'uuid', nullable: true },
      },
      required: ['file', 'classification'],
    },
  })
  @ApiOperation({ summary: 'Sube un documento real a MinIO con metadatos en PostgreSQL (ADMIN y FINANCE; SUPERVISOR operativo o comprobante propio).' })
  @ApiOkResponse({ type: DocumentDto })
  upload(
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: UploadDocumentDto,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() request: AuthenticatedRequest,
  ): Promise<DocumentDto> {
    if (!file) {
      throw new BadRequestException({ code: 'DOCUMENT_FILE_REQUIRED', message: 'Se requiere un archivo' } as never);
    }
    return this.documents.upload(projectId, dto, file, request.user!);
  }

  @Get('documents/:id/download')
  @ApiOperation({ summary: 'Descarga autorizada del contenido como attachment; sin objectKey ni credenciales (ADR-05/08).' })
  async download(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Res() response: Response): Promise<void> {
    const result = await this.documents.download(id, request.user!);
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Content-Disposition', `attachment; filename="${result.originalName}"`);
    response.setHeader('Content-Length', String(result.size));
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(result.buffer);
  }

  @Delete('documents/:id')
  @RequirePermissions(Permission.ExpensesVoid)
  @ApiOperation({ summary: 'Baja trazable del documento; SUPERVISOR no elimina comprobantes financieros (ADR-06).' })
  @ApiOkResponse({ type: DocumentDto })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeleteDocumentDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<DocumentDto> {
    return this.documents.remove(id, dto, request.user!);
  }
}

