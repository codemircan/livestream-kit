import type { OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import type { Logger } from 'pino';
import { requestIds, tryLog } from '../logging.js';
import { drizzle } from './driver.js';

export class Database implements OnApplicationShutdown {
  private readonly pool: Pool;
  private readonly db;

  constructor(
    connectionString: string,
    private readonly logger: Logger,
  ) {
    this.pool = new Pool({ connectionString, connectionTimeoutMillis: 3000, query_timeout: 3000 });
    this.pool.on('error', () => {
      tryLog(() => logger.error({ code: 'DATABASE_POOL_ERROR' }, 'Idle database connection lost'));
    });
    this.db = drizzle(this.pool);
  }

  async isReady() {
    try {
      await this.db.execute('SELECT 1');
      return true;
    } catch {
      tryLog(() =>
        this.logger.warn(
          { code: 'DATABASE_UNAVAILABLE', requestId: requestIds.getStore() },
          'Database readiness check failed',
        ),
      );
      return false;
    }
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
