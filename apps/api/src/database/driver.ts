import { createRequire } from 'node:module';
import type { Pool } from 'pg';

// Drizzle 0.45 pulls incompatible declarations for several dialects into NodeNext.
// Keep the runtime boundary narrow without disabling project declaration checks.
export const {
  drizzle,
}: {
  drizzle(pool: Pool): { execute(query: 'SELECT 1'): PromiseLike<unknown> };
} = createRequire(import.meta.url)('drizzle-orm/node-postgres');
