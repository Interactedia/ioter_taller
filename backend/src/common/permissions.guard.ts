import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthenticatedRequest } from './authenticated-request';
import { PERMISSIONS_KEY } from './decorators';
import { AppException } from './errors';
import { Permission, roleHasPermission } from './roles';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;
    if (!user) {
      throw AppException.unauthorized();
    }

    const granted = required.every((permission) => roleHasPermission(user.role, permission));
    if (!granted) {
      throw AppException.forbidden('FORBIDDEN', 'Permiso denegado');
    }
    return true;
  }
}
