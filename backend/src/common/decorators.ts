import { SetMetadata } from '@nestjs/common';
import { Permission } from './roles';

export const PERMISSIONS_KEY = 'permissions';
export const IS_PUBLIC_KEY = 'isPublic';

/** Marca una ruta como publica (health, login). Todo lo demas exige sesion por defecto. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Declara los permisos requeridos por la operacion; denegado por defecto. */
export const RequirePermissions = (...permissions: Permission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
