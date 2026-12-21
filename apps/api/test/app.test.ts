import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { AppModule, configureApp } from '../src/app.js';
import { readConfig } from '../src/config.js';

describe('API', () => {
  it('serves versioned health over HTTP and correlates requests without logging secrets', async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const app = module.createNestApplication();
    const logs: string[] = [];
    configureApp(
      app,
      pino(
        {},
        {
          write: (line: string) => {
            logs.push(line);
          },
        },
      ),
    );
    try {
      await app.listen(0, '127.0.0.1');
      const origin = await app.getUrl();
      const result = await fetch(origin + '/api/v1/health?token=synthetic-query', {
        headers: { authorization: 'Bearer synthetic-header', 'x-request-id': 'synthetic-id' },
      });
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ status: 'ok' });
      const id = result.headers.get('x-request-id');
      expect(id).toBeTruthy();
      expect(JSON.parse(logs[0] ?? '{}')).toMatchObject({
        requestId: id,
        method: 'GET',
        statusCode: 200,
      });
      expect(logs.join('')).not.toContain('synthetic');
      const missing = await fetch(origin + '/health');
      expect(missing.status).toBe(404);
      expect(missing.headers.get('x-request-id')).not.toBe(id);
    } finally {
      await app.close();
    }
  });

  it('validates environment settings before listening', () => {
    expect(readConfig({})).toEqual({ port: 3000, level: 'info' });
    expect(readConfig({ API_PORT: '4000', LOG_LEVEL: 'warn' })).toEqual({
      port: 4000,
      level: 'warn',
    });
    for (const port of ['0', '65536', '3.5', '3000x']) {
      expect(() => readConfig({ API_PORT: port })).toThrow('API_PORT');
    }
    expect(() => readConfig({ LOG_LEVEL: 'invalid' })).toThrow('LOG_LEVEL');
  });
});
