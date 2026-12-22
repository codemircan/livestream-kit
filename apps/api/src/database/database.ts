import type { OnApplicationShutdown } from '@nestjs/common';
import { Pool } from 'pg';
import type { Logger } from 'pino';
import { requestIds, tryLog } from '../logging.js';
import { drizzle, type Transaction } from './driver.js';

// A deliberate application conflict must roll back before the caller receives false.
export class TransactionConflict extends Error {}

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

  async setupState() {
    // One snapshot. Never promote an account created by the old public endpoint.
    const { rows } = await this.db.execute<{ initialized: boolean; populated: boolean }>(
      'SELECT EXISTS (SELECT 1 FROM instance_admin) AS initialized, EXISTS (SELECT 1 FROM users) AS populated',
    );
    const state = rows[0];
    if (state?.initialized) return 'initialized';
    if (state?.initialized === false && state.populated === false) return 'required';
    return 'blocked';
  }

  async transaction(work: (tx: Transaction) => Promise<void>) {
    const client = await this.pool.connect();
    let committed = false;
    try {
      await drizzle(client).transaction(work);
      committed = true;
      return true;
    } catch (error) {
      if (error instanceof TransactionConflict) return false;
      // eslint-disable-next-line preserve-caught-error -- Drizzle causes can contain bound password hashes.
      throw new Error('DATABASE_TRANSACTION_FAILED');
    } finally {
      // Discard the connection if BEGIN, a statement, COMMIT or ROLLBACK failed.
      client.release(!committed);
    }
  }

  async onApplicationShutdown() {
    await this.pool.end();
  }
}
