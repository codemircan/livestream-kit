import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { HealthResponse } from '@livestream-kit/shared';
import { Controller, Get, Module, type INestApplication } from '@nestjs/common';
import type { Logger } from 'pino';

@Controller('health')
class HealthController {
  @Get()
  health(): HealthResponse {
    return { status: 'ok' };
  }
}

@Module({ controllers: [HealthController] })
export class AppModule {}

export function configureApp(app: INestApplication, logger: Logger) {
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const requestId = randomUUID();
    response.setHeader('X-Request-Id', requestId);
    // Only log selected fields. URLs, headers and bodies can carry credentials.
    response.once('finish', () => {
      logger.info(
        { requestId, method: request.method, statusCode: response.statusCode },
        'Request completed',
      );
    });
    next();
  });
}
