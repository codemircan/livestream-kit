import 'reflect-metadata';
import { performance } from 'node:perf_hooks';
import type { INestApplication } from '@nestjs/common';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host.js';
import { Test } from '@nestjs/testing';
import { Pool } from 'pg';
import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule, configureApp } from '../src/app.js';
import { hashPassword, verifyPassword } from '../src/auth/password.js';
import { SetupLimit } from '../src/auth/setup-limit.js';
import { nestLogger } from '../src/logging.js';

const email = 'synthetic+kit@example.test';
const password = '  synthetic long passphrase 🦦  ';
const owner = '00000000-0000-4000-8000-000000000001';

it('uses independent Argon2id salts and verifies the exact password', async () => {
  const first = await hashPassword(password);
  const second = await hashPassword(password);
  expect(first.startsWith('$argon2id$v=19$m=65536,t=3,p=1$')).toBe(true);
  expect(first.split('$')[4] !== second.split('$')[4]).toBe(true);
  expect(await verifyPassword(first, password)).toBe(true);
  expect(await verifyPassword(first, password.trim())).toBe(false);
  expect(await verifyPassword('$argon2id$invalid', password)).toBe(false);
}, 15000);

it('bounds the entire endpoint and releases attempts after a rolling minute', () => {
  const guard = new SetupLimit();
  const clock = vi.spyOn(performance, 'now').mockReturnValue(0);
  const admit = (ip: number) =>
    guard.canActivate(new ExecutionContextHost([{ socket: { remoteAddress: `192.0.2.${ip}` } }]));
  try {
    for (let n = 1; n <= 60; n++) expect(admit(n)).toBe(true);
    clock.mockReturnValue(59_999);
    expect(() => admit(61)).toThrow('Too Many Requests');
    clock.mockReturnValue(60_000);
    expect(admit(61)).toBe(true);
  } finally {
    clock.mockRestore();
  }
});

// Exercise real Drizzle SQL, transaction control and hashing. Only pg I/O is simulated.
function mockClient(state: { initialized: boolean }, userId = owner) {
  const statements: string[] = [];
  const release = vi.fn();
  const client = {
    statements,
    release,
    duplicate: false,
    failAt: '',
    storedHash: '',
    storedEmail: '',
    adminId: '',
    workspace: [] as string[],
    async query({ text }: { text: string }, params: string[]) {
      statements.push(text);
      if (client.failAt && text.includes(client.failAt)) {
        throw new Error(`synthetic driver details ${password} ${client.storedHash}`);
      }
      if (text.startsWith('insert into "users"')) {
        client.storedEmail = params[0] ?? '';
        client.storedHash = params[1] ?? '';
        return { rows: client.duplicate ? [] : [[userId]] };
      }
      if (text.startsWith('insert into "instance_admin"')) {
        if (state.initialized) return { rows: [] };
        client.adminId = params[0] ?? '';
        return { rows: [[client.adminId]] };
      }
      if (text.startsWith('insert into "workspaces"')) client.workspace = params;
      if (text === 'commit' && client.adminId) state.initialized = true;
      return { rows: [] };
    },
  };
  return client;
}

describe('local setup over HTTP with mocked PostgreSQL', () => {
  let app: INestApplication;
  let url: string;
  let client: ReturnType<typeof mockClient>;
  let lines: string[];
  let state: { initialized: boolean; populated: boolean };
  const readState = vi.fn(async () => ({ rows: [{ ...state }] }));

  beforeEach(async () => {
    state = { initialized: false, populated: false };
    client = mockClient(state);
    readState.mockReset();
    vi.spyOn(Pool.prototype, 'query').mockImplementation(readState);
    vi.spyOn(Pool.prototype, 'connect').mockImplementation(vi.fn(async () => client));
    lines = [];
    const logger = pino({ level: 'debug' }, { write: (line: string) => lines.push(line) });
    const module = await Test.createTestingModule({
      imports: [AppModule.register('postgres://test:synthetic@localhost/test', logger)],
    }).compile();
    app = module.createNestApplication({ logger: nestLogger(logger) });
    await configureApp(app, logger);
    await app.listen(0, '127.0.0.1');
    url = (await app.getUrl()) + '/api/v1/setup/initialize';
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await app?.close();
    expect(/synthetic|argon2|password_hash|insert into/i.test(lines.join(''))).toBe(false);
  });

  async function post(
    body: unknown,
    expected: number | number[],
    forwarded = '192.0.2.1',
    path = url,
  ) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': forwarded },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const requestId = response.headers.get('x-request-id');
    expect(requestId).toBeTruthy();
    expect(Array.isArray(expected) ? expected : [expected]).toContain(response.status);
    expect(response.headers.has('set-cookie')).toBe(false);
    const text = await response.text();
    expect(/synthetic|argon2|password_hash|insert into/i.test(text)).toBe(false);
    expect(JSON.parse(text)).toEqual(
      response.status === 201
        ? { setupRequired: false }
        : { statusCode: response.status, message: response.statusText, requestId },
    );
    return response.status;
  }

  async function status(required: boolean) {
    const response = await fetch(new URL('status', url));
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ setupRequired: required });
    expect(readState).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringMatching(/EXISTS .*instance_admin.*EXISTS .*users/),
      }),
      [],
    );
  }

  it('creates an administrator and workspace atomically and permanently closes setup', async () => {
    await status(true);
    await post({ email: '  Synthetic+KIT@Example.TEST ', password }, 201);
    await status(false);
    await post({ email, password }, 409);
    await post({ email: 'other@example.test', password }, 409);
    expect(Pool.prototype.connect).toHaveBeenCalledTimes(1);
    expect(client.statements).toEqual([
      'begin',
      expect.stringMatching(
        /insert into "users".*"email_verified_at".*values \(default, \$1, \$2, default, default, default\).*on conflict .*"email".*do nothing returning "id"/,
      ),
      expect.stringMatching(
        /insert into "instance_admin".*on conflict do nothing returning "user_id"/,
      ),
      expect.stringMatching(/insert into "workspaces".*"name", "owner_user_id"/),
      'commit',
    ]);
    expect(client.storedEmail).toBe(email);
    expect(client.storedHash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(client.storedHash, password)).toBe(true);
    expect(client.adminId).toBe(owner);
    expect(client.workspace).toEqual(["S's workspace", owner]);
    expect(client.release).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('never reuses an existing account when an email insert loses a race', async () => {
    client.duplicate = true;
    await post({ email, password }, 409);
    expect(client.statements).toEqual(['begin', expect.stringContaining('do nothing'), 'rollback']);
    expect(client.workspace).toEqual([]);
  });

  it('allows only one commit when two requests both observe an empty instance', async () => {
    const other = mockClient(state, '00000000-0000-4000-8000-000000000002');
    const clients = [client, other];
    const bothChecked = Promise.withResolvers<void>();
    readState.mockImplementation(async () => {
      if (readState.mock.calls.length === 2) bothChecked.resolve();
      await bothChecked.promise;
      return { rows: [{ initialized: false, populated: false }] };
    });
    vi.mocked(Pool.prototype.connect)
      .mockImplementationOnce(vi.fn(async () => client))
      .mockImplementationOnce(vi.fn(async () => other));

    const results = await Promise.all([
      post({ email, password }, [201, 409]),
      post({ email: 'other@example.test', password }, [201, 409]),
    ]);
    expect(results.sort()).toEqual([201, 409]);
    expect(clients.map((item) => item.statements.at(-1)).sort()).toEqual(['commit', 'rollback']);
    expect(clients.filter((item) => item.workspace.length)).toHaveLength(1);
    for (const item of clients) {
      expect(item.statements.some((text) => text.includes('insert into "instance_admin"'))).toBe(
        true,
      );
      expect(item.release).toHaveBeenCalledExactlyOnceWith(!item.adminId);
    }
  });

  it('blocks legacy databases without promoting existing users', async () => {
    state.populated = true;
    expect((await fetch(new URL('status', url))).status).toBe(409);
    await post({ email, password }, 409);
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it('rejects public registration before and after setup without querying PostgreSQL', async () => {
    const path = new URL('/api/v1/auth/register', url).href;
    await post({ email, password }, 410, undefined, path);
    state.initialized = true;
    await post({ email, password }, 410, undefined, path);
    expect(readState).not.toHaveBeenCalled();
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it('fails closed if the setup state cannot be read', async () => {
    readState.mockRejectedValue(new Error('synthetic connection details'));
    const response = await fetch(new URL('status', url));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      statusCode: 500,
      message: 'Internal Server Error',
      requestId: response.headers.get('x-request-id'),
    });
    await post({ email, password }, 500);
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it.each(['users', 'instance_admin', 'workspaces'])(
    'rolls back and sanitizes an error inserting %s',
    async (table) => {
      client.failAt = 'insert into "' + table + '"';
      await post({ email, password }, 500);
      expect(client.statements[0]).toBe('begin');
      expect(client.statements.at(-2)).toContain(client.failAt);
      expect(client.statements.at(-1)).toBe('rollback');
      expect(client.statements).not.toContain('commit');
      expect(client.release).toHaveBeenCalledExactlyOnceWith(true);
      await status(true);
    },
  );

  it('rejects invalid addresses and malformed bodies before storage', async () => {
    for (const value of ['synthetic', 'a..b@example.test', 'x'.repeat(65) + '@example.test', 42]) {
      await post({ email: value, password }, 400);
    }
    await post('{"email":"synthetic",', 400);
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it('requires a JSON object containing both credentials', async () => {
    for (const body of [{ email }, { password }, [], {}]) await post(body, 400);
    const response = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({
      statusCode: 415,
      message: 'Unsupported Media Type',
      requestId: response.headers.get('x-request-id'),
    });
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it('rejects invalid passwords including short Unicode and oversized values', async () => {
    for (const value of [
      null,
      '🦦'.repeat(14),
      ' '.repeat(20),
      'x'.repeat(129),
      password + '\ud800',
    ]) {
      await post({ email, password: value }, 400);
    }
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
  });

  it('rejects injected account fields and limits attempts even if forwarded headers change', async () => {
    for (const key of ['ownerUserId', 'workspaceId', 'role', 'emailVerifiedAt', 'passwordHash']) {
      await post({ email, password, [key]: owner }, 400);
    }
    await post({ email, password }, 429, '192.0.2.2');
    expect(Pool.prototype.connect).not.toHaveBeenCalled();
    const health = await fetch(new URL('/api/v1/health', url));
    expect(await health.json()).toEqual({ status: 'ok' });
  });
});
