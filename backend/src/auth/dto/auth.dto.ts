import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class SessionDto {
  @ApiProperty({ description: 'Token opaco de sesion (Bearer).' })
  token: string;

  @ApiProperty({ description: 'Vencimiento absoluto (UTC).' })
  expiresAt: Date;
}

export class MeDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  email: string;

  @ApiProperty()
  name: string;

  @ApiProperty({ enum: Role })
  role: Role;

  @ApiProperty()
  active: boolean;
}
