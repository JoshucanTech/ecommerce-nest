import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

@Injectable()
export class RequestLoggerMiddleware implements NestMiddleware {
  private logger = new Logger('HTTP');

  use(request: Request, response: Response, next: NextFunction): void {
    const { ip, method } = request;
    const path = request.originalUrl.split('?')[0];
    const startedAt = Date.now();

    response.on('finish', () => {
      const { statusCode } = response;
      const contentLength = response.get('content-length');

      this.logger.log(
        `${method} ${path} ${statusCode} ${Date.now() - startedAt}ms - ${contentLength ?? 0}b - ${ip}`,
      );
    });

    next();
  }
}
