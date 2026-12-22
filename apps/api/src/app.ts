import type {
  IncomingMessage,
  OutgoingHttpHeader,
  OutgoingHttpHeaders,
  ServerResponse,
} from 'node:http';
import type { HealthResponse } from '@livestream-kit/shared';
import {
  Controller,
  Get,
  Inject,
  Module,
  NotFoundException,
  ServiceUnavailableException,
  type DynamicModule,
  type INestApplication,
} from '@nestjs/common';
import type { Logger } from 'pino';
import { DisabledRegistrationController, SetupController } from './auth/setup.js';
import { Database } from './database/database.js';
import { HttpErrorFilter } from './http-errors.js';
import { logRequest, requestIds, requestState } from './logging.js';

@Controller('health')
class HealthController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Get()
  health(): HealthResponse {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready() {
    if (!(await this.database.isReady())) throw new ServiceUnavailableException();
    return { status: 'ok' };
  }
}

@Module({ controllers: [HealthController, SetupController, DisabledRegistrationController] })
export class AppModule {
  static register(databaseUrl: string, logger: Logger): DynamicModule {
    return {
      module: AppModule,
      providers: [{ provide: Database, useFactory: () => new Database(databaseUrl, logger) }],
    };
  }
}

type ResponseHeaders = OutgoingHttpHeaders | OutgoingHttpHeader[];

// Explicit writeHead fields override setHeader, including duplicate raw name/value pairs.
function withoutRequestId(headers?: ResponseHeaders): ResponseHeaders | undefined {
  if (!headers) return undefined;
  if (Array.isArray(headers)) {
    return headers.filter(
      (_, index) => String(headers[index - (index % 2)]).toLowerCase() !== 'x-request-id',
    );
  }
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => name.toLowerCase() !== 'x-request-id'),
  );
}

export async function configureApp(app: INestApplication, logger: Logger) {
  const errors = new HttpErrorFilter(logger);
  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();
  app.useGlobalFilters(errors);
  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const state = requestState(response);
    const { requestId } = state;
    response.setHeader('X-Request-Id', requestId);

    // Both implicit writes (write/end) and explicit headers pass through writeHead.
    const writeHead = response.writeHead.bind(response);
    let sentStatus: number | undefined;
    response.writeHead = (
      status: number,
      reasonOrHeaders?: string | ResponseHeaders,
      headers?: ResponseHeaders,
    ) => {
      const reason = typeof reasonOrHeaders === 'string' ? reasonOrHeaders : undefined;
      const fields = typeof reasonOrHeaders === 'object' ? reasonOrHeaders : headers;
      response.setHeader('X-Request-Id', requestId);
      const result = writeHead(status, reason, withoutRequestId(fields));
      sentStatus = response.statusCode;
      return result;
    };

    // One completion record for direct responses and filtered exceptions alike.
    response.once('finish', () => {
      state.completionRecorded = true;
      logRequest(
        logger,
        requestId,
        request.method,
        sentStatus ?? response.statusCode,
        state.unexpected,
      );
    });
    requestIds.run(requestId, next);
  });

  // Nest registers its 404 handler only under the global prefix. Handle remaining
  // paths after route registration so Express cannot send its default HTML page.
  await app.init();
  app.use((_request: IncomingMessage, response: ServerResponse) => {
    errors.send(response, new NotFoundException());
  });
}
