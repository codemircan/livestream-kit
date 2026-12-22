import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { pino } from 'pino';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppModule, configureApp } from '../src/app.js';
import { ConfigurationError, readConfig, readDatabaseUrl } from '../src/config.js';
import { nestLogger, startupCode } from '../src/logging.js';

const databaseUrl = 'postgresql://tester:synthetic%40password@localhost:5432/test';

describe('database configuration', () => {
  it('accepts both PostgreSQL URL schemes and preserves encoded credentials', () => {
    for (const value of [
      databaseUrl,
      'postgres://test:synthetic@postgres/db?sslmode=verify-full',
    ]) {
      expect(readConfig({ DATABASE_URL: value }).databaseUrl).toBe(value);
    }
  });

  it('rejects missing or malformed URLs without exposing the rejected value', () => {
    for (const value of [
      undefined,
      '',
      'synthetic',
      'https://user:synthetic@localhost/test',
      'postgres://localhost/test',
      'postgres://user:synthetic@localhost/',
      'postgres://user:synthetic@localhost:0/db',
      'postgres://user:synthetic@localhost:65536/db',
      'postgres://user:synthetic%xx@localhost/db',
      'postgres://user:synthetic@localhost/db#fragment',
      'postgres://user:synthetic password@localhost/db',
    ]) {
      const read = () => readDatabaseUrl({ DATABASE_URL: value });
      expect(read).toThrow(ConfigurationError);
      expect(read).toThrow(/^INVALID_DATABASE_URL$/);
    }
    expect(startupCode(new ConfigurationError('INVALID_DATABASE_URL'))).toBe(
      'INVALID_DATABASE_URL',
    );
  });
});

describe('database readiness with mocked PostgreSQL I/O', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('checks through Drizzle, isolates failures, recovers and drains the pool on close', async () => {
    const lines: string[] = [];
    const logger = pino({ level: 'debug' }, { write: (line: string) => lines.push(line) });
    const failure = new Error('synthetic driver failure ' + databaseUrl);
    const query = vi.fn().mockResolvedValue({ rows: [{ result: 1 }] });
    const queries = vi.spyOn(Pool.prototype, 'query').mockImplementation(query);
    const end = vi.spyOn(Pool.prototype, 'end');
    const module = await Test.createTestingModule({
      imports: [AppModule.register(databaseUrl, logger)],
    }).compile();
    const app = module.createNestApplication({ logger: nestLogger(logger) });
    try {
      await configureApp(app, logger);
      await app.listen(0, '127.0.0.1');
      const health = (await app.getUrl()) + '/api/v1/health';
      const live = await fetch(health);
      expect(live.status).toBe(200);
      expect(await live.json()).toEqual({ status: 'ok' });
      expect(query).not.toHaveBeenCalled();

      const ready = await fetch(health + '/ready');
      expect(ready.status).toBe(200);
      expect(await ready.json()).toEqual({ status: 'ok' });
      expect(query).toHaveBeenCalledWith(expect.objectContaining({ text: 'SELECT 1' }), []);
      const pool = queries.mock.contexts[0];
      if (!(pool instanceof Pool)) throw new Error('Expected a PostgreSQL pool');
      expect(pool.options.connectionString).toBe(databaseUrl);
      pool.emit('error', failure);
      expect(lines.join('')).toContain('DATABASE_POOL_ERROR');

      query.mockRejectedValueOnce(failure);
      const unavailable = await fetch(health + '/ready');
      const requestId = unavailable.headers.get('x-request-id');
      expect(requestId).toBeTruthy();
      expect(unavailable.status).toBe(503);
      expect(await unavailable.json()).toEqual({
        statusCode: 503,
        message: 'Service Unavailable',
        requestId,
      });
      expect(lines.map((line) => JSON.parse(line))).toContainEqual(
        expect.objectContaining({ code: 'DATABASE_UNAVAILABLE', requestId }),
      );
      expect(lines.join('')).not.toContain('synthetic');

      const recovered = await fetch(health + '/ready');
      expect(recovered.status).toBe(200);
      expect(await recovered.json()).toEqual({ status: 'ok' });
      expect(queries).toHaveBeenCalledTimes(3);
      expect(queries.mock.contexts.every((context) => context === pool)).toBe(true);
      expect(end).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
    expect(end).toHaveBeenCalledTimes(1);
    expect(end.mock.contexts[0]).toBe(queries.mock.contexts[0]);
  });
});
