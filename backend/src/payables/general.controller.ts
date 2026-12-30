import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  StreamableFile,
  Header,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiTags,
} from '@nestjs/swagger';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission as P } from '../common/roles';
import { ArchiveAccountDto } from '../treasury-accounts/treasury-accounts.dto';
import { GeneralInput, GeneralQuery, GeneralView, GeneralList, ReceiptId } from './general.dto';
import { GeneralService } from './general.service';

@ApiBearerAuth()
@ApiTags('general-expenses')
@Controller('general-expenses')
export class GeneralController {
  constructor(private service: GeneralService) {}

  @Get()
  @ApiOkResponse({ type: GeneralList })
  @RequirePermissions(P.PayablesRead)
  list(@Query() query: GeneralQuery) {
    return this.service.list(query);
  }

  @Get(':id')
  @ApiOkResponse({ type: GeneralView })
  @RequirePermissions(P.PayablesRead)
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.service.get(id);
  }

  @Post()
  @ApiCreatedResponse({ type: GeneralView })
  @RequirePermissions(P.PayablesWrite, P.TreasuryMovementsWrite)
  create(@Body() input: GeneralInput, @Req() req: AuthenticatedRequest) {
    return this.service.create(input, req.user!.userId);
  }

  @Post(':id/void')
  @ApiCreatedResponse({ type: GeneralView })
  @RequirePermissions(P.PayablesWrite, P.ExpensesVoid)
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ArchiveAccountDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.cancel(id, input.reason, req.user!.userId);
  }

  @Post(':id/receipts')
  @ApiCreatedResponse({ type: ReceiptId })
  @RequirePermissions(P.PayablesWrite)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 0 } }))
  upload(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.upload(id, file, req.user!.userId);
  }

  @Post(':id/payments/:applicationId/receipts')
  @ApiCreatedResponse({ type: ReceiptId })
  @RequirePermissions(P.PayablesWrite)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024, files: 1, fields: 0 } }))
  uploadPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('applicationId', ParseUUIDPipe) applicationId: string,
    @UploadedFile() file: Express.Multer.File,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.upload(id, file, req.user!.userId, applicationId);
  }

  @Get(':id/receipts/:receiptId/download')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @RequirePermissions(P.PayablesRead)
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    const { buffer, type } = await this.service.download(id, receiptId);
    return new StreamableFile(buffer, { type, disposition: 'attachment; filename="' + receiptId + '"' });
  }
}
