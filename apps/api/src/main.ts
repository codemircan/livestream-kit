import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule, configureApp } from './app.js';
import { readConfig } from './config.js';
import { createApiLogger, nestLogger, startupCode, tryLog } from './logging.js';

const logger = createApiLogger();

async function bootstrap() {
  const { port, level, databaseUrl } = readConfig(process.env);
  logger.level = level;
  const app = await NestFactory.create(AppModule.register(databaseUrl, logger), {
    abortOnError: false,
    logger: nestLogger(logger),
  });
  await configureApp(app, logger);
  await app.listen(port, '127.0.0.1');
  tryLog(() => logger.info({ port }, 'API listening'));
}

bootstrap().catch((error: unknown) => {
  process.exitCode = 1;
  tryLog(() => logger.fatal({ code: startupCode(error) }, 'API startup failed'));
});
