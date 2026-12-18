import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthenticatedRequest } from './authenticated-request';
import { ErrorBody } from './errors';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Http');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AuthenticatedRequest>();
    const requestId = request.requestId ?? 'unknown';

    const body = this.toBody(exception, requestId);

    if (body.statusCode >= 500) {
      this.logger.error(
        { requestId, method: request.method, path: request.originalUrl, code: body.code },
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    ctx.getResponse().status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId: string): ErrorBody {
    if (exception instanceof HttpException) {
      const payload = exception.getResponse();
      if (typeof payload === 'string') {
        return {
          statusCode: exception.getStatus(),
          code: this.defaultCode(exception.getStatus()),
          message: payload,
          requestId,
        };
      }
      const object = payload as Record<string, unknown>;
      const validationDetails = Array.isArray(object.message) ? object.message : undefined;
      const message = Array.isArray(object.message) ? 'Invalid request' : typeof object.message === 'string' ? object.message : exception.message;
      return {
        statusCode: exception.getStatus(),
        code: typeof object.code === 'string' ? object.code : this.defaultCode(exception.getStatus()),
        message,
        requestId,
        ...(validationDetails === undefined && object.details === undefined
          ? {}
          : { details: validationDetails ?? object.details }),
      };
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      if (exception.code === 'P2002') {
        return {
          statusCode: HttpStatus.CONFLICT,
          code: 'CONFLICT',
          message: 'Ya existe un registro con los mismos datos unicos',
          requestId,
        };
      }
      if (exception.code === 'P2025') {
        return {
          statusCode: HttpStatus.NOT_FOUND,
          code: 'NOT_FOUND',
          message: 'Recurso no encontrado',
          requestId,
        };
      }
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
      message: 'Error interno',
      requestId,
    };
  }

  private defaultCode(status: number): string {
    switch (status) {
      case HttpStatus.BAD_REQUEST:
        return 'VALIDATION_ERROR';
      case HttpStatus.UNAUTHORIZED:
        return 'UNAUTHENTICATED';
      case HttpStatus.FORBIDDEN:
        return 'FORBIDDEN';
      case HttpStatus.NOT_FOUND:
        return 'NOT_FOUND';
      case HttpStatus.CONFLICT:
        return 'CONFLICT';
      default:
        return 'ERROR';
    }
  }
}
