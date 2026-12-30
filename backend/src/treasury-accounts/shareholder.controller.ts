import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Header,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { Permission as P } from '../common/roles';
import { RequirePermissions } from '../common/decorators';
import { PaginationQueryDto } from '../common/pagination';
import { ReverseInput } from './operations.dto';
import { Participation, NewShareholder, ShareMovement } from './shareholder.dto';
import { ShareholderService } from './shareholder.service';
@ApiBearerAuth()
@ApiTags('shareholders')
@Controller('shareholders')
export class ShareholderController {
  constructor(private service: ShareholderService) {}
  @Get()
  @RequirePermissions(P.ShareholderRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({ description: 'Socios y participación total asignada' })
  list(@Query() q: PaginationQueryDto) {
    return this.service.list(q);
  }
  @Post()
  @RequirePermissions(P.ShareholderWrite)
  @ApiCreatedResponse({ description: 'Socio y porcentaje registrado' })
  create(@Body() input: NewShareholder, @Req() req: AuthenticatedRequest) {
    return this.service.change(input, req.user!.userId);
  }
  @Post(':id/participation')
  @RequirePermissions(P.ShareholderWrite)
  change(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: Participation,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.change(input, req.user!.userId, id);
  }
  @Get(':id/movements')
  @RequirePermissions(P.ShareholderRead)
  @Header('Cache-Control', 'private, no-store')
  @ApiOkResponse({
    description:
      'Historial paginado y saldos independientes de capital, retiros, préstamos e intereses en MXN',
  })
  history(@Param('id', ParseUUIDPipe) id: string, @Query() q: PaginationQueryDto) {
    return this.service.history(id, q);
  }
  @Post(':id/movements')
  @RequirePermissions(P.ShareholderWrite, P.TreasuryMovementsWrite)
  post(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ShareMovement,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.post(id.toLowerCase(), input, req.user!.userId);
  }
  @Post(':id/movements/:op/reverse')
  @RequirePermissions(P.ShareholderWrite, P.TreasuryMovementsReverse)
  reverse(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('op', ParseUUIDPipe) op: string,
    @Body() input: ReverseInput,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.service.post(id.toLowerCase(), input, req.user!.userId, op.toLowerCase());
  }
  @Post('movements/:id/receipts')
  @RequirePermissions(P.ShareholderWrite)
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
  @Get('movements/:id/receipts/:receiptId/download')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @ApiOkResponse({ schema: { type: 'string', format: 'binary' } })
  @RequirePermissions(P.ShareholderRead)
  async download(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('receiptId', ParseUUIDPipe) receiptId: string,
  ) {
    const { buffer, type } = await this.service.download(id, receiptId);
    return new StreamableFile(buffer, { type, disposition: 'attachment; filename="' + receiptId + '"' });
  }
}
