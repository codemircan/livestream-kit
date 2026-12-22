import { createRequire } from 'node:module';
import type { Pool, PoolClient } from 'pg';
import type { instanceAdmin, users, workspaces } from './schema.js';

// Drizzle 0.45 pulls incompatible declarations for several dialects into NodeNext.
// Keep the runtime boundary narrow without disabling project declaration checks.
export interface Transaction {
  insert(table: typeof users): {
    values(row: { email: string; passwordHash: string }): {
      onConflictDoNothing(options: { target: typeof users.email }): {
        returning(fields: { id: typeof users.id }): PromiseLike<{ id: string }[]>;
      };
    };
  };
  insert(table: typeof workspaces): {
    values(row: { name: string; ownerUserId: string }): PromiseLike<unknown>;
  };
  insert(table: typeof instanceAdmin): {
    values(row: { userId: string }): {
      onConflictDoNothing(): {
        returning(fields: {
          userId: typeof instanceAdmin.userId;
        }): PromiseLike<{ userId: string }[]>;
      };
    };
  };
}

export const {
  drizzle,
}: {
  drizzle(client: Pool | PoolClient): {
    execute<T extends Record<string, unknown>>(query: string): PromiseLike<{ rows: T[] }>;
    transaction(work: (tx: Transaction) => Promise<void>): Promise<void>;
  };
} = createRequire(import.meta.url)('drizzle-orm/node-postgres');
