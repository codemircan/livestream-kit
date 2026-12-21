import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { pino } from 'pino';
import { AppModule, configureApp } from './app.js';
import { readConfig } from './config.js';

const logger = pino({ name: 'api' });

async function bootstrap() {
  const { port, level } = readConfig(process.env);
  logger.level = level;
  const app = await NestFactory.create(AppModule, {
    abortOnError: false,
    logger: {
      log: (message: string) => logger.debug(message),
      warn: () => logger.warn('Nest warning'),
      error: () => logger.error('Nest error'),
    },
  });
  configureApp(app, logger);
  await app.listen(port, '127.0.0.1');
  logger.info({ port }, 'API listening');
}

bootstrap().catch((error: unknown) => {
  const code = error instanceof Error && 'code' in error ? error.code : undefined;
  logger.fatal({ code }, 'API startup failed. Check API_PORT, LOG_LEVEL and port availability.');
  process.exitCode = 1;
});
