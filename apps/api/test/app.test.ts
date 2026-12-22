import 'reflect-metadata';
import { EventEmitter, once } from 'node:events';
import type { ServerResponse } from 'node:http';
import { setImmediate as nextTurn } from 'node:timers/promises';
import {
  ConflictException,
  Controller,
  Get,
  Logger,
  Param,
  Res,
  ServiceUnavailableException,
  type INestApplication,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { pino, type Logger as PinoLogger } from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule, configureApp } from '../src/app.js';
import { readConfig } from '../src/config.js';
import { createApiLogger, nestLogger, startupCode } from '../src/logging.js';

const databaseUrl = 'postgresql://tester:synthetic-password@localhost/test';

// These routes exist only in the test module.
@Controller('test')
class ErrorController {
  @Get('unexpected')
  async unexpected() {
    await Promise.resolve();
    new Logger('ExceptionsHandler').warn('synthetic-warning');
    throw new Error('synthetic-internal-details');
  }

  @Get('conflict')
  conflict() {
    throw new ConflictException({ message: 'synthetic-password', details: 'synthetic-details' });
  }

  @Get('unavailable')
  unavailable() {
    throw new ServiceUnavailableException('synthetic-service-details');
  }

  @Get('reason/:kind')
  customReason(@Res() response: ServerResponse, @Param('kind') kind: string) {
    response.statusMessage = 'synthetic-sensitive-reason';
    return kind === 'expected' ? this.conflict() : this.unexpected();
  }

  @Get('stale-length/:kind')
  staleLength(@Res() response: ServerResponse, @Param('kind') kind: string) {
    response.setHeader('Content-Length', kind === 'expected' ? '5' : '0');
    return kind === 'expected' ? this.conflict() : this.unexpected();
  }

  @Get('overwrite')
  async overwrite(@Res() response: ServerResponse) {
    new Logger('ExceptionsHandler').warn('synthetic-before-overwrite');
    response.setHeader('X-Request-Id', 'synthetic-replacement');
    await nextTurn();
    throw new ConflictException('synthetic-conflict');
  }

  @Get('direct')
  direct(@Res() response: ServerResponse) {
    response.statusCode = 409;
    response.end();
  }

  @Get('late')
  async late(@Res() response: ServerResponse) {
    const finished = once(response, 'finish');
    response.statusCode = 409;
    response.end('conflict');
    await finished;
    await nextTurn();
    throw new Error('synthetic-after-finish');
  }

  @Get('partial')
  partial(@Res() response: ServerResponse) {
    response.statusCode = 202;
    response.statusMessage = 'Already accepted';
    response.write('accepted');
    response.statusCode = 500; // A later mutation cannot change the transmitted 202.
    throw new Error('synthetic-after-headers');
  }

  @Get('direct-overwrite/:kind')
  directOverwrite(@Res() response: ServerResponse, @Param('kind') kind: string) {
    new Logger('ExceptionsHandler').warn('synthetic-before-overwrite');
    response.setHeader('X-Request-Id', 'synthetic-replacement');
    if (kind === 'object') {
      response.writeHead(200, { 'x-request-id': 'synthetic-explicit', 'X-Control': 'kept' });
    } else if (kind === 'raw') {
      response.writeHead(202, 'Accepted', [
        'X-Request-Id',
        'synthetic-first',
        'X-Control',
        'kept',
        'x-request-id',
        'synthetic-last',
      ]);
    } else {
      response.statusCode = 409;
    }
    response.end('direct');
  }
}

async function startApp(logger: PinoLogger) {
  const module = await Test.createTestingModule({
    imports: [AppModule.register(databaseUrl, logger)],
    controllers: [ErrorController],
  }).compile();
  const app = module.createNestApplication({ logger: nestLogger(logger) });
  await configureApp(app, logger);
  await app.listen(0, '127.0.0.1');
  return app;
}

function captureLogs() {
  const lines: string[] = [];
  const logger = pino(
    { level: 'debug' },
    {
      write: (line: string) => {
        lines.push(line);
      },
    },
  );
  return {
    logger,
    lines,
    entries: () => lines.map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

describe('API over HTTP', () => {
  const logs = captureLogs();
  let app: INestApplication;
  let origin: string;

  beforeAll(async () => {
    app = await startApp(logs.logger);
    origin = await app.getUrl();
  });

  afterAll(async () => {
    await app?.close();
  });

  const headers = { authorization: 'Bearer synthetic-header', 'x-request-id': 'synthetic-id' };

  it('keeps health unchanged and generates distinct request IDs', async () => {
    const [first, second] = await Promise.all([
      fetch(origin + '/api/v1/health?token=synthetic-query', { headers }),
      fetch(origin + '/api/v1/health', { headers }),
    ]);
    for (const response of [first, second]) {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: 'ok' });
      const requestId = response.headers.get('x-request-id');
      expect(requestId).toBeTruthy();
      expect(logs.entries()).toContainEqual(
        expect.objectContaining({ requestId, method: 'GET', statusCode: 200 }),
      );
    }
    expect(first.headers.get('x-request-id')).not.toBe(second.headers.get('x-request-id'));
    expect(logs.lines.join('')).not.toContain('synthetic');
  });

  it.each([
    ['/api/v1/missing?token=synthetic-query', 404, 'Not Found', 'HTTP_CLIENT_ERROR'],
    ['/api/v1/missing/synthetic-path', 404, 'Not Found', 'HTTP_CLIENT_ERROR'],
    ['/health', 404, 'Not Found', 'HTTP_CLIENT_ERROR'],
    ['/api/v2/synthetic-path', 404, 'Not Found', 'HTTP_CLIENT_ERROR'],
    ['/api/v1/test/conflict', 409, 'Conflict', 'HTTP_CLIENT_ERROR'],
    ['/api/v1/test/unavailable', 503, 'Service Unavailable', 'HTTP_SERVER_ERROR'],
    ['/api/v1/test/unexpected', 500, 'Internal Server Error', 'UNEXPECTED_ERROR'],
    ['/api/v1/test/reason/expected', 409, 'Conflict', 'HTTP_CLIENT_ERROR'],
    ['/api/v1/test/reason/unexpected', 500, 'Internal Server Error', 'UNEXPECTED_ERROR'],
    ['/api/v1/test/stale-length/expected', 409, 'Conflict', 'HTTP_CLIENT_ERROR'],
    ['/api/v1/test/stale-length/unexpected', 500, 'Internal Server Error', 'UNEXPECTED_ERROR'],
  ] as const)('sanitizes %s and preserves HTTP %i', async (path, statusCode, message, code) => {
    const response = await fetch(origin + path, { headers });
    const requestId = response.headers.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(requestId).not.toBe(headers['x-request-id']);
    expect(response.status).toBe(statusCode);
    expect(response.statusText).toBe(message);
    expect(response.headers.get('content-type')).toMatch(/^application\/json/);
    const body = await response.text();
    expect(body).not.toContain('synthetic');
    expect(JSON.parse(body)).toEqual({ statusCode, message, requestId });
    expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength(body)));
    expect(logs.entries()).toContainEqual(
      expect.objectContaining({
        requestId,
        statusCode,
        code,
        level: statusCode < 500 ? 40 : 50,
      }),
    );
    if (code === 'UNEXPECTED_ERROR') {
      expect(logs.entries()).toContainEqual(
        expect.objectContaining({ requestId, level: 40, context: 'ExceptionsHandler' }),
      );
    }
    expect(logs.lines.join('')).not.toContain('synthetic');
  });

  it('sanitizes JSON parser errors before controller dispatch', async () => {
    const result = await fetch(origin + '/api/v1/health', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"synthetic-body":',
    });
    const requestId = result.headers.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(result.status).toBe(400);
    expect(await result.json()).toEqual({ statusCode: 400, message: 'Bad Request', requestId });
    expect(logs.lines.join('')).not.toContain('synthetic');
  });

  it('restores the original ID after a controller overwrites the response header', async () => {
    const start = logs.lines.length;
    const result = await fetch(origin + '/api/v1/test/overwrite', { headers });
    const entries = logs.entries().slice(start);
    const requestId = entries.find((entry) => entry.context === 'ExceptionsHandler')?.requestId;
    expect(requestId).toBeTruthy();
    expect(result.status).toBe(409);
    expect(result.headers.get('x-request-id')).toBe(requestId);
    expect(await result.json()).toEqual({ statusCode: 409, message: 'Conflict', requestId });
    expect(entries.filter((entry) => entry.statusCode)).toMatchObject([
      { statusCode: 409, requestId },
    ]);
    expect(logs.lines.join('')).not.toContain('synthetic');
  });

  it('logs direct 409 responses once at warning level', async () => {
    const result = await fetch(origin + '/api/v1/test/direct');
    await result.text();
    const requestId = result.headers.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(result.status).toBe(409);
    expect(logs.entries().filter((entry) => entry.requestId === requestId)).toMatchObject([
      { level: 40, statusCode: 409, code: 'HTTP_CLIENT_ERROR' },
    ]);
  });

  it.each([
    ['late', 409, 'conflict', 'after_finish'],
    ['partial', 202, 'accepted', 'after_headers'],
  ] as const)(
    'keeps the transmitted status for %s exceptions',
    async (path, statusCode, body, phase) => {
      const response = await fetch(origin + '/api/v1/test/' + path, { headers });
      const requestId = response.headers.get('x-request-id');
      expect(requestId).toBeTruthy();
      expect(response.status).toBe(statusCode);
      expect(response.statusText).toBe(path === 'partial' ? 'Already accepted' : 'Conflict');
      expect(await response.text()).toBe(body);
      if (path === 'late') {
        expect(response.headers.get('content-length')).toBe(String(Buffer.byteLength(body)));
      }
      const records = () => logs.entries().filter((entry) => entry.requestId === requestId);
      await expect
        .poll(() => records().filter((entry) => entry.code === 'LATE_RESPONSE_ERROR'))
        .toMatchObject([{ level: 50, phase }]);
      expect(records().filter((entry) => entry.statusCode !== undefined)).toMatchObject([
        { statusCode, level: statusCode === 409 ? 40 : 30 },
      ]);
      expect(logs.lines.join('')).not.toContain('synthetic');
    },
  );

  it.each([
    ['implicit', 409],
    ['object', 200],
    ['raw', 202],
  ] as const)('restores the authoritative ID for direct %s headers', async (kind, statusCode) => {
    const start = logs.lines.length;
    const response = await fetch(origin + '/api/v1/test/direct-overwrite/' + kind, { headers });
    expect(response.status).toBe(statusCode);
    expect(await response.text()).toBe('direct');
    if (kind !== 'implicit') expect(response.headers.get('x-control')).toBe('kept');
    const entries = logs.entries().slice(start);
    const requestId = entries.find((entry) => entry.context === 'ExceptionsHandler')?.requestId;
    expect(requestId).toBeTruthy();
    expect(response.headers.get('x-request-id')).toBe(requestId);
    expect(entries.filter((entry) => entry.statusCode)).toMatchObject([{ statusCode, requestId }]);
    expect(logs.lines.join('')).not.toContain('synthetic');
  });

  it('records one status per request with isolated IDs during concurrent mixed traffic', async () => {
    const cases = [
      ['/api/v1/health', 200],
      ['/api/v1/test/direct', 409],
      ['/api/v1/test/direct-overwrite/object', 200],
      ['/api/v1/test/late', 409],
      ['/api/v1/test/partial', 202],
      ['/api/v1/test/overwrite', 409],
      ['/api/v1/test/unexpected', 500],
      ['/api/v1/missing', 404],
      ['/outside', 404],
    ] as const;
    const start = logs.lines.length;
    const requests = Array.from({ length: 4 }, () => cases).flat();
    const results = await Promise.all(
      requests.map(async ([path, status]) => {
        const response = await fetch(origin + path, { headers });
        const requestId = response.headers.get('x-request-id');
        expect(requestId).toBeTruthy();
        expect(response.status).toBe(status);
        const body = await response.text();
        if (status >= 400 && path !== '/api/v1/test/direct' && path !== '/api/v1/test/late')
          expect(JSON.parse(body).requestId).toBe(requestId);
        return { path, status, requestId };
      }),
    );
    expect(new Set(results.map((r) => r.requestId)).size).toBe(requests.length);
    const latePaths = new Set(['/api/v1/test/late', '/api/v1/test/partial']);
    await expect
      .poll(() =>
        logs
          .entries()
          .slice(start)
          .filter((entry) => entry.code === 'LATE_RESPONSE_ERROR'),
      )
      .toHaveLength(results.filter(({ path }) => latePaths.has(path)).length);
    const entries = logs.entries().slice(start);
    expect(entries.filter((entry) => entry.statusCode)).toHaveLength(requests.length);
    for (const { path, status, requestId } of results) {
      const correlated = entries.filter((entry) => entry.requestId === requestId);
      expect(correlated.filter((entry) => entry.statusCode)).toMatchObject([
        { statusCode: status },
      ]);
      expect(correlated.filter((entry) => entry.code === 'LATE_RESPONSE_ERROR')).toHaveLength(
        latePaths.has(path) ? 1 : 0,
      );
      if (path.endsWith('/unexpected') || path.endsWith('/overwrite') || path.endsWith('/object')) {
        expect(correlated.filter((entry) => entry.context === 'ExceptionsHandler')).toHaveLength(1);
      }
    }
    expect(logs.lines.join('')).not.toContain('synthetic');
  });
});

describe('logging failures', () => {
  it('isolates throwing level-change listeners when disabling a failed destination', () => {
    let writes = 0;
    let changes = 0;
    const destination = Object.assign(new EventEmitter(), {
      write() {
        writes++;
      },
    });
    const logger = createApiLogger(destination);
    logger.on('level-change', () => {
      changes++;
      throw new Error('synthetic-level-change');
    });
    const fail = () => destination.emit('error', new Error('synthetic-destination'));
    expect(fail).not.toThrow();
    expect(logger.level).toBe('silent');
    expect(fail).not.toThrow();
    logger.error('After failure');
    expect(changes).toBe(1);
    expect(writes).toBe(0);
  });

  it('keeps health and sanitized errors intact when every destination write throws', async () => {
    const attempts: Record<string, unknown>[] = [];
    const logger = pino(
      { level: 'debug' },
      {
        write(line: string) {
          attempts.push(JSON.parse(line));
          throw new Error('synthetic-destination-failure');
        },
      },
    );
    // Monitor without intercepting exceptions or overriding Vitest's failure handler.
    const uncaught: Error[] = [];
    const monitor = (err: Error) => {
      uncaught.push(err);
    };
    process.on('uncaughtExceptionMonitor', monitor);
    let app: INestApplication | undefined;
    try {
      app = await startApp(logger);
      const origin = await app.getUrl();
      for (const [path, statusCode, message] of [
        ['/api/v1/missing?token=synthetic-query', 404, 'Not Found'],
        ['/synthetic-segment', 404, 'Not Found'],
        ['/api/v1/test/unexpected', 500, 'Internal Server Error'],
        ['/api/v1/health', 200, 'OK'],
      ] as const) {
        const response = await fetch(origin + path);
        const requestId = response.headers.get('x-request-id');
        expect(requestId).toBeTruthy();
        expect(response.status).toBe(statusCode);
        expect(response.headers.get('content-type')).toMatch(/^application\/json/);
        const body = await response.text();
        expect(body).not.toContain('synthetic');
        expect(JSON.parse(body)).toEqual(
          statusCode === 200 ? { status: 'ok' } : { statusCode, message, requestId },
        );
        expect(
          attempts.filter((entry) => entry.requestId === requestId && entry.statusCode),
        ).toMatchObject([{ statusCode }]);
      }
      expect(attempts).toContainEqual(
        expect.objectContaining({ context: 'ExceptionsHandler', level: 40 }),
      );
      await nextTurn();
      expect(uncaught).toHaveLength(0);
    } finally {
      process.off('uncaughtExceptionMonitor', monitor);
      await app?.close();
    }
  });

  it('silences a destination after an asynchronous error event without retrying it', async () => {
    let writes = 0;
    const destination = Object.assign(new EventEmitter(), {
      write() {
        writes++;
        queueMicrotask(() => destination.emit('error', new Error('synthetic-async-failure')));
      },
    });
    const logger = createApiLogger(destination);
    logger.info('First write');
    await nextTurn();
    expect(logger.level).toBe('silent');
    logger.error('Second write');
    expect(writes).toBe(1);
  });
});

describe('diagnostics', () => {
  it('distinguishes configuration errors without including rejected values', () => {
    const env = { DATABASE_URL: databaseUrl };
    expect(readConfig(env)).toEqual({ port: 3000, level: 'info', databaseUrl });
    expect(readConfig({ ...env, API_PORT: '4000', LOG_LEVEL: 'warn' })).toEqual({
      port: 4000,
      level: 'warn',
      databaseUrl,
    });
    for (const port of ['0', '65536', '3.5', '3000x']) {
      expect(() => readConfig({ API_PORT: port })).toThrow('INVALID_API_PORT');
    }
    expect(() => readConfig({ LOG_LEVEL: 'synthetic-level' })).toThrow('INVALID_LOG_LEVEL');
  });

  it('allows only recognized startup error codes', () => {
    const error = new Error('synthetic-message');
    expect(startupCode(Object.assign(error, { code: 'EADDRINUSE' }))).toBe('EADDRINUSE');
    expect(startupCode(Object.assign(error, { code: 'synthetic-code' }))).toBe(
      'API_STARTUP_FAILED',
    );
  });

  it('retains safe framework contexts and drops arbitrary messages, objects and stacks', () => {
    const logs = captureLogs();
    const adapter = nestLogger(logs.logger);
    adapter.error(new TypeError('synthetic-password'), 'synthetic-stack', 'ExceptionHandler');
    adapter.warn({ token: 'synthetic-token' }, 'synthetic-context');
    adapter.log('https://example.invalid/synthetic-path?token=synthetic-token', 'RouterExplorer');
    expect(logs.entries()).toMatchObject([
      { level: 50, context: 'ExceptionHandler', code: 'NEST_TYPE_ERROR' },
      { level: 40, context: 'Nest' },
      { level: 20, context: 'RouterExplorer' },
    ]);
    expect(logs.lines.join('')).not.toContain('synthetic');
  });
});
