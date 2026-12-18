import { HttpException, HttpStatus } from '@nestjs/common';

export type ErrorBody = {
  statusCode: number;
  code: string;
  message: string;
  requestId: string;
  details?: unknown;
};

/** Error de negocio con codigo estable del contrato (ADR-06). */
export class AppException extends HttpException {
  constructor(status: number, code: string, message: string, details?: unknown) {
    super({ statusCode: status, code, message, ...(details === undefined ? {} : { details }) }, status);
  }

  static badRequest(code: string, message: string, details?: unknown): AppException {
    return new AppException(HttpStatus.BAD_REQUEST, code, message, details);
  }

  static unauthorized(code = 'UNAUTHENTICATED', message = 'Credenciales invalidas'): AppException {
    return new AppException(HttpStatus.UNAUTHORIZED, code, message);
  }

  static forbidden(code = 'FORBIDDEN', message = 'Permiso denegado'): AppException {
    return new AppException(HttpStatus.FORBIDDEN, code, message);
  }

  static notFound(code = 'NOT_FOUND', message = 'Recurso no encontrado'): AppException {
    return new AppException(HttpStatus.NOT_FOUND, code, message);
  }

  static conflict(code: string, message: string, details?: unknown): AppException {
    return new AppException(HttpStatus.CONFLICT, code, message, details);
  }
}
