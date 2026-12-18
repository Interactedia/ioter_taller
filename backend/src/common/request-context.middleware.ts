import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from './authenticated-request';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  private readonly logger = new Logger('Request');

  use(request: AuthenticatedRequest, response: Response, next: NextFunction): void {
    const requestId = request.header('x-request-id')?.trim() || randomUUID();
    request.requestId = requestId;
    response.setHeader('x-request-id', requestId);

    const startedAt = process.hrtime.bigint();
    response.on('finish', () => {
      const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
      this.logger.log(
        JSON.stringify({
          requestId,
          method: request.method,
          route: request.route?.path ?? request.originalUrl,
          status: response.statusCode,
          durationMs: Number(durationMs.toFixed(2)),
          actor: request.user?.userId ?? null,
        }),
      );
    });

    next();
  }
}
