import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PrismaService } from '../prisma/prisma.service';
import { AuthenticatedRequest } from './authenticated-request';
import { IS_PUBLIC_KEY } from './decorators';
import { AppException } from './errors';
import { hashSessionToken } from './session-token';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request.header('authorization'));
    if (!token) {
      throw AppException.unauthorized('UNAUTHENTICATED', 'Credenciales invalidas');
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(token) },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt.getTime() <= Date.now()) {
      throw AppException.unauthorized('UNAUTHENTICATED', 'Credenciales invalidas');
    }
    if (!session.user.active) {
      throw AppException.unauthorized('USER_INACTIVE', 'Usuario inactivo');
    }

    // El rol vigente se lee del usuario en cada peticion (ADR-08).
    request.user = {
      userId: session.user.id,
      sessionId: session.id,
      role: session.user.role,
      email: session.user.email,
      name: session.user.name,
    };
    return true;
  }

  private extractToken(header: string | undefined): string | null {
    if (!header) {
      return null;
    }
    const [scheme, value] = header.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !value) {
      return null;
    }
    return value.trim();
  }
}
