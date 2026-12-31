import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { RequirePermissions } from '../common/decorators';
import { Permission as P } from '../common/roles';
import { AppException } from '../common/errors';
import { ReverseInput } from '../treasury-accounts/operations.dto';
import { AdjustmentInput, ClassifyPurchase, LinkSettlement, SaleHistory, SettlementInput, VatQuery } from './vat.dto';
import { VatService } from './vat.service';

function source(kind:string){if(!['PROJECT','GENERAL'].includes(kind))throw AppException.badRequest('VAT_SOURCE_INVALID','Origen inválido.');return kind;}
function admin(req:AuthenticatedRequest){if(req.user!.role!==Role.ADMIN)throw AppException.forbidden();return req.user!.userId;}
@ApiTags('administrative-vat')
@ApiBearerAuth()
@Controller('administrative-vat')
export class VatController {
  constructor(private readonly service:VatService){}
  @Get() @RequirePermissions(P.DashboardFinanceRead)
  report(@Query() q:VatQuery){return this.service.report(q);}
  @Post('sales/:id/reconcile') @RequirePermissions(P.ProjectsFinancial)
  reconcile(@Param('id',ParseUUIDPipe) id:string,@Body() input:SaleHistory,@Req() req:AuthenticatedRequest){
    return this.service.reconcile(id,input,admin(req));}
  @Get('purchases/:kind/:id/classifications') @RequirePermissions(P.PayablesRead)
  classifications(@Param('kind') kind:string,@Param('id',ParseUUIDPipe) id:string){return this.service.classifications(source(kind),id);}
  @Post('purchases/:kind/:id/classifications') @RequirePermissions(P.PayablesWrite)
  classify(@Param('kind') kind:string,@Param('id',ParseUUIDPipe) id:string,@Body() input:ClassifyPurchase,@Req() req:AuthenticatedRequest){
    return this.service.classify(source(kind),id,input,req.user!.userId);}
  @Post('adjustments') @RequirePermissions(P.DashboardFinanceRead)
  adjust(@Body() input:AdjustmentInput,@Req() req:AuthenticatedRequest){return this.service.adjust(input,admin(req));}
  @Post('settlements') @RequirePermissions(P.TreasuryMovementsWrite)
  settle(@Body() input:SettlementInput,@Req() req:AuthenticatedRequest){return this.service.settle(input,req.user!.userId);}
  @Post('settlements/:id/reverse') @RequirePermissions(P.TreasuryMovementsReverse)
  reverse(@Param('id',ParseUUIDPipe) id:string,@Body() input:ReverseInput,@Req() req:AuthenticatedRequest){
    return this.service.settle(input,req.user!.userId,id);}
  @Post('settlements/:id/link') @RequirePermissions(P.TreasuryMovementsWrite)
  link(@Param('id',ParseUUIDPipe) id:string,@Body() input:LinkSettlement,@Req() req:AuthenticatedRequest){
    return this.service.linkSettlement(id,input,admin(req));}
}
