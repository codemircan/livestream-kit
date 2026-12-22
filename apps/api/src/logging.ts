import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { ServerResponse } from 'node:http';
import type { LoggerService } from '@nestjs/common';
import { pino, type DestinationStream, type Logger } from 'pino';
import { ConfigurationError } from './config.js';

export const requestIds = new AsyncLocalStorage<string>();

// Keep the original ID available even when a callback runs outside its async context.
const requests = new WeakMap<
  ServerResponse,
  { readonly requestId: string; unexpected: boolean; completionRecorded: boolean }
>();

export function requestState(response: ServerResponse) {
  let state = requests.get(response);
  if (!state) {
    state = { requestId: randomUUID(), unexpected: false, completionRecorded: false };
    requests.set(response, state);
  }
  return state;
}

export function tryLog(write: () => void) {
  try {
    write();
  } catch {
    // Drop this record. Reporting a failed write through the same sink can recurse.
  }
}

export function createApiLogger(
  destination: DestinationStream & Pick<NodeJS.EventEmitter, 'on'> = pino.destination(),
) {
  const logger = pino({ name: 'api' }, destination);
  destination.on('error', () => {
    // Pino changes the level before invoking potentially throwing level-change listeners.
    tryLog(() => {
      if (logger.level !== 'silent') logger.level = 'silent';
    });
  });
  return logger;
}

export function logRequest(
  logger: Logger,
  requestId: string,
  method: string | undefined,
  statusCode: number,
  unexpected = false,
) {
  const fields = { requestId, method, statusCode };
  tryLog(() => {
    if (statusCode >= 500) {
      const code = unexpected ? 'UNEXPECTED_ERROR' : 'HTTP_SERVER_ERROR';
      logger.error({ ...fields, code }, 'Request failed');
    } else if (statusCode >= 400) {
      logger.warn({ ...fields, code: 'HTTP_CLIENT_ERROR' }, 'Request rejected');
    } else {
      logger.info(fields, 'Request completed');
    }
  });
}

const frameworkContexts = new Set([
  'NestFactory',
  'NestApplication',
  'InstanceLoader',
  'RoutesResolver',
  'RouterExplorer',
  'ExceptionHandler',
  'ExceptionsHandler',
  'ExpressAdapter',
  'LegacyRouteConverter',
]);

export function startupCode(error: unknown) {
  if (error instanceof ConfigurationError) return error.code;
  if (error instanceof Error && 'code' in error) {
    switch (error.code) {
      case 'EADDRINUSE':
      case 'EADDRNOTAVAIL':
      case 'EACCES':
        return error.code;
    }
  }
  return 'API_STARTUP_FAILED';
}

export function nestLogger(logger: Logger): LoggerService {
  // Nest's optional arguments can contain either a context or a stack trace.
  // Only forward known framework names, never the original message or arguments.
  function write(level: 'debug' | 'warn' | 'error' | 'fatal') {
    return (message: unknown, ...args: unknown[]) => {
      const last = args.at(-1);
      const context = typeof last === 'string' && frameworkContexts.has(last) ? last : 'Nest';
      tryLog(() =>
        logger[level](
          {
            context,
            requestId: requestIds.getStore(),
            code:
              message instanceof TypeError
                ? 'NEST_TYPE_ERROR'
                : message instanceof Error
                  ? 'NEST_EXCEPTION'
                  : 'NEST_EVENT',
          },
          'Nest framework event',
        ),
      );
    };
  }
  return {
    log: write('debug'),
    debug: write('debug'),
    verbose: write('debug'),
    warn: write('warn'),
    error: write('error'),
    fatal: write('fatal'),
  };
}
