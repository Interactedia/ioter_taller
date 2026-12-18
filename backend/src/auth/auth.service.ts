import { Injectable, Logger } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from '../common/errors';
import { generateSessionToken, hashSessionToken } from '../common/session-token';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { MeDto, SessionDto } from './dto/auth.dto';

export const SESSION_TTL_HOURS = 12; // expiracion absoluta (ADR-08)
const MAX_FAILED_ATTEMPTS = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;

type FailureEntry = { count: number; firstAt: number };

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');
  // ponytail: limite de intentos en memoria; el ADR fija 19 tablas y no autoriza tabla de intentos.
  // Techo conocido: se reinicia al reiniciar el proceso. Sustituir por contador en PostgreSQL si el volumen lo exige.
  private readonly failures = new Map<string, FailureEntry>();
  private dummyHash: Promise<string> | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async login(dto: LoginDto, clientKey: string): Promise<SessionDto> {
    const email = normalizeEmail(dto.email);
    const key = `${email}|${clientKey}`;
    this.assertNotRateLimited(key);

    const user = await this.prisma.user.findUnique({ where: { email } });
    const passwordOk = await this.verifyPassword(user?.passwordHash ?? null, dto.password);

    if (!user || !user.active || !passwordOk) {
      this.registerFailure(key);
      throw AppException.unauthorized('INVALID_CREDENTIALS', 'Credenciales invalidas');
    }

    this.failures.delete(key);
    const token = generateSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 60 * 60 * 1000);
    await this.prisma.session.create({
      data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt },
    });

    return { token, expiresAt };
  }

  async logout(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<{ revokedSessions: number }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.active) {
      throw AppException.unauthorized();
    }
    if (!(await this.verifyPassword(user.passwordHash, dto.currentPassword))) {
      throw AppException.badRequest('INVALID_CURRENT_PASSWORD', 'La contrasena actual no coincide');
    }

    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    let revokedSessions = 0;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      // Cambiar la contrasena propia revoca todas las sesiones del usuario (ADR-08).
      const result = await tx.session.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      revokedSessions = result.count;
    });

    return { revokedSessions };
  }

  async me(userId: string): Promise<MeDto> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw AppException.notFound();
    }
    return { id: user.id, email: user.email, name: user.name, role: user.role, active: user.active };
  }

  /** Revoca todas las sesiones del usuario (desactivacion o reset de contrasena). */
  async revokeAllSessions(userId: string): Promise<number> {
    const result = await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }


  private async verifyPassword(hash: string | null, password: string): Promise<boolean> {
    if (!hash) {
      // Verificacion ficticia para no distinguir usuario inexistente por tiempo de respuesta.
      this.dummyHash ??= argon2.hash('ioter-dummy-password', { type: argon2.argon2id });
      await argon2.verify(await this.dummyHash, password).catch(() => false);
      return false;
    }
    return argon2.verify(hash, password).catch(() => false);
  }

  private assertNotRateLimited(key: string): void {
    const entry = this.failures.get(key);
    if (!entry) {
      return;
    }
    if (Date.now() - entry.firstAt > FAILURE_WINDOW_MS) {
      this.failures.delete(key);
      return;
    }
    if (entry.count >= MAX_FAILED_ATTEMPTS) {
      throw new AppException(429, 'RATE_LIMITED', 'Demasiados intentos fallidos. Intentelo mas tarde.');
    }
  }

  private registerFailure(key: string): void {
    const entry = this.failures.get(key);
    if (!entry || Date.now() - entry.firstAt > FAILURE_WINDOW_MS) {
      this.failures.set(key, { count: 1, firstAt: Date.now() });
      return;
    }
    entry.count += 1;
    if (entry.count === MAX_FAILED_ATTEMPTS) {
      this.logger.warn(`Limite de intentos alcanzado para ${key.split('|')[0]}`);
    }
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
