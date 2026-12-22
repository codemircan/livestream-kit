export class ConfigurationError extends Error {
  constructor(readonly code: 'INVALID_API_PORT' | 'INVALID_LOG_LEVEL') {
    super(code);
  }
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
  return { port: Number(port), level };
}
