import { ApiProperty, OmitType } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { MovementInput } from './movements.dto';

export class TransferInput extends MovementInput {
  @ApiProperty({ format: 'uuid' }) @IsUUID() sourceId: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() destinationId: string;
}

export class ReverseInput extends OmitType(MovementInput, ['amount'] as const) {}

class LineView {
  @ApiProperty() accountId: string;
  @ApiProperty() amount: string;
}

export class OperationView {
  @ApiProperty() id: string;
  @ApiProperty({ type: String, nullable: true }) reversalOfId: string | null;
  @ApiProperty() actorId: string;
  @ApiProperty() reason: string;
  @ApiProperty({ format: 'date' }) occurredOn: string;
  @ApiProperty({ type: [LineView] }) lines: LineView[];
}
