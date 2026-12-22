export class ConfigurationError extends Error {
  constructor(readonly code: 'INVALID_API_PORT' | 'INVALID_LOG_LEVEL' | 'INVALID_DATABASE_URL') {
    super(code);
  }
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv) {
  const value = env.DATABASE_URL ?? '';
  const url = URL.parse(value);
  if (
    !url ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.port === '0' ||
    !/^\/[^/]+$/.test(url.pathname) ||
    url.hash ||
    /\s/.test(value)
  ) {
    throw new ConfigurationError('INVALID_DATABASE_URL');
  }
  try {
    decodeURIComponent(value);
  } catch {
    throw new ConfigurationError('INVALID_DATABASE_URL');
  }
  return value;
}

export function readConfig(env: NodeJS.ProcessEnv) {
  const port = env.API_PORT ?? '3000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new ConfigurationError('INVALID_API_PORT');
  }
  const level = env.LOG_LEVEL ?? 'info';
  if (!['debug', 'info', 'warn', 'error'].includes(level)) {
    throw new ConfigurationError('INVALID_LOG_LEVEL');
  }
  return { port: Number(port), level, databaseUrl: readDatabaseUrl(env) };
}
