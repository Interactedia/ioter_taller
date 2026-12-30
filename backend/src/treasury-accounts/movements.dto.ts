import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsUUID, Matches } from 'class-validator';
import { ArchiveAccountDto } from './treasury-accounts.dto';

export class MovementInput extends ArchiveAccountDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  clientRequestId: string;

  @ApiProperty({ format: 'date', description: 'Fecha operativa en Mérida. Primera apertura fija el corte global.' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  @IsDateString({ strict: true })
  occurredOn: string;

  @ApiProperty({ description: 'Variación firmada en MXN. Deuda negativa. Cero solo para apertura.' })
  @Matches(/^-?\d{1,12}(\.\d{1,2})?$/)
  amount: string;
}

export class MovementView {
  @ApiProperty({ type: String, nullable: true }) reversalOfId: string | null;
  @ApiProperty() id: string;
  @ApiProperty() accountId: string;
  @ApiProperty() actorId: string;
  @ApiProperty() opening: boolean;
  @ApiProperty() amount: string;
  @ApiProperty() reason: string;
  @ApiProperty({ format: 'date' }) occurredOn: string;
  @ApiProperty({ format: 'date-time' }) createdAt: string;
}

export class AccountHistory {
  @ApiProperty({ type: String, nullable: true }) balance: string | null;
  @ApiProperty({ type: String, nullable: true }) openingDate: string | null;
  @ApiProperty({ type: [MovementView] }) items: MovementView[];
  @ApiProperty() page: number;
  @ApiProperty() limit: number;
  @ApiProperty() total: number;
}
