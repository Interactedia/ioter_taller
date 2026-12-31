import { Module, Controller, Get, Post, Body, Query, Header, Req, HttpCode } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Matches, IsUUID, IsIn, IsInt, Min, Length, ValidateIf } from 'class-validator';
import { RequirePermissions } from '../common/decorators';
import { Permission } from '../common/roles';
import { AuthenticatedRequest } from '../common/authenticated-request';
import { PaginationQueryDto } from '../common/pagination';
import { EquilibriumService } from './equilibrium.service';
const month = /^[1-9]\d{3}-(0[1-9]|1[0-2])$/;
const money = /^\d{1,12}(\.\d{1,2})?$/;
const optional = (_: unknown, v: unknown) => v !== undefined;
export class Rule {
  @ApiProperty() @Matches(month) period: string;
  @ApiProperty() @IsIn(['categoryId', 'workerId', 'expenseId', 'generalId', 'payrollId']) scope: string;
  @ApiProperty() @IsUUID() id: string;
  @ApiProperty() @IsInt() @Min(0) revision: number;
  @ApiProperty() @IsIn(['FIXED', 'VARIABLE', 'MIXED', 'EXCEPTIONAL']) kind: string;
  @ApiPropertyOptional() @ValidateIf(optional) @Matches(money) fixed?: string;
  @ApiProperty() @Matches(/\S/) @Length(1, 500) reason: string;
  @ApiProperty() @Matches(/\S/) @Length(1, 200) evidence: string;
}
export class Report extends PaginationQueryDto {
  @ApiProperty() @Matches(month) period: string;
  @ApiPropertyOptional() @ValidateIf(optional) @Matches(money) target?: string;
}
export class Plan extends Report {
  @ApiProperty() @Matches(money) fixed: string;
  @ApiPropertyOptional()
  @ValidateIf(optional)
  @Matches(/^(100|[0-9]{1,2}(\.\d{1,4})?)$/)
  manualPercent?: string;
}
@ApiTags('break-even')
@ApiBearerAuth()
@Controller('break-even')
class Controller20 {
  constructor(private service: EquilibriumService) {}
  @Get()
  @RequirePermissions(Permission.Equilibrium)
  @Header('Cache-Control', 'private, no-store')
  read(@Query() q: Report) {
    return this.service.report(q);
  }
  @Post('simulate')
  @HttpCode(200)
  @RequirePermissions(Permission.Equilibrium)
  @Header('Cache-Control', 'private, no-store')
  plan(@Body() q: Plan) {
    return this.service.report(q, q);
  }
  @Get('rules')
  @RequirePermissions(Permission.Equilibrium)
  @Header('Cache-Control', 'private, no-store')
  history(@Query() q: PaginationQueryDto) {
    return this.service.history(q.page, q.limit);
  }
  @Post('rules')
  @RequirePermissions(Permission.Equilibrium)
  @Header('Cache-Control', 'private, no-store')
  rule(@Body() q: Rule, @Req() req: AuthenticatedRequest) {
    return this.service.rule(q, req.user!.userId);
  }
}
@Module({ controllers: [Controller20], providers: [EquilibriumService] })
export class EquilibriumModule {}
