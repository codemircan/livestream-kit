import { STATUS_CODES, type ServerResponse } from 'node:http';
import { Catch, HttpException, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { Logger } from 'pino';
import { requestState, tryLog } from './logging.js';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: Logger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<ServerResponse>();
    this.send(response, exception);
  }

  send(response: ServerResponse, exception: unknown) {
    const state = requestState(response);
    const { requestId } = state;
    if (response.headersSent || response.writableEnded) {
      const phase = state.completionRecorded
        ? 'after_finish'
        : response.writableEnded
          ? 'after_end'
          : 'after_headers';
      if (!response.writableEnded && !response.destroyed) response.end();
      tryLog(() =>
        this.logger.error(
          { requestId, code: 'LATE_RESPONSE_ERROR', phase },
          'Exception after response started',
        ),
      );
      return;
    }

    const status = exception instanceof HttpException ? exception.getStatus() : undefined;
    const expected =
      status !== undefined && Number.isInteger(status) && status >= 400 && status <= 599;
    const statusCode = expected ? status : 500;
    state.unexpected = !expected;

    // Nest's default 404 message includes the original URL, including its query.
    const message = STATUS_CODES[statusCode] ?? 'Request Failed';
    const body = JSON.stringify({ statusCode, message, requestId });
    response.statusCode = statusCode;
    response.statusMessage = message;
    response.setHeader('Content-Type', 'application/json; charset=utf-8');
    // Removing Content-Length alone suppresses Node's automatic length header.
    if (response.hasHeader('Content-Length')) {
      response.setHeader('Content-Length', Buffer.byteLength(body));
    }
    response.end(body);
  }
}
