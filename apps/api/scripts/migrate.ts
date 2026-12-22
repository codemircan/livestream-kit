import { createRequire } from 'node:module';
import { Pool } from 'pg';
import { migrationsFolder } from '../drizzle.config.js';
import { ConfigurationError, readDatabaseUrl } from '../src/config.js';
import { drizzle } from '../src/database/driver.js';

const {
  migrate,
}: {
  migrate(db: ReturnType<typeof drizzle>, options: { migrationsFolder: string }): Promise<void>;
} = createRequire(import.meta.url)('drizzle-orm/node-postgres/migrator');

async function run() {
  const pool = new Pool({
    connectionString: readDatabaseUrl(process.env),
    connectionTimeoutMillis: 5000,
    max: 1,
  });
  pool.on('error', () => {
    process.exitCode = 1;
    console.error('Migration connection lost');
  });
  try {
    await migrate(drizzle(pool), { migrationsFolder });
  } finally {
    await pool.end();
  }
}

run().catch((error: unknown) => {
  process.exitCode = 1;
  console.error(error instanceof ConfigurationError ? error.code : 'Database migration failed');
});
