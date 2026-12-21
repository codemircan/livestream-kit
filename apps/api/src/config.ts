export function readConfig(env: NodeJS.ProcessEnv) {
  const port = env.API_PORT ?? '3000';
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('API_PORT must be an integer from 1 to 65535');
  }
  const level = env.LOG_LEVEL ?? 'info';
  if (!['debug', 'info', 'warn', 'error'].includes(level)) {
    throw new Error('LOG_LEVEL must be debug, info, warn or error');
  }
  return { port: Number(port), level };
}
