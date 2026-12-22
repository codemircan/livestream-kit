import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { expect, it } from 'vitest';
import { readDatabaseUrl } from '../src/config.js';

// Opt in only with a migrated, disposable database. Never fall back to DATABASE_URL.
const testUrl = process.env.TEST_DATABASE_URL;

it.skipIf(!testUrl)(
  'enforces email and workspace constraints on PostgreSQL',
  async () => {
    const client = new Client({
      connectionString: readDatabaseUrl({ DATABASE_URL: testUrl }),
      connectionTimeoutMillis: 3000,
      query_timeout: 3000,
    });

    async function rejects(sql: string, params: (string | null)[], code: string) {
      await client.query('SAVEPOINT constraint_check');
      await expect(client.query(sql, params)).rejects.toMatchObject({ code });
      await client.query('ROLLBACK TO SAVEPOINT constraint_check');
      await client.query('RELEASE SAVEPOINT constraint_check');
    }

    try {
      await client.connect();
      await client.query('BEGIN');
      try {
        const email = randomUUID() + '@example.test';
        const user =
          "INSERT INTO users (email, password_hash) VALUES ($1, 'synthetic-hash') RETURNING id";
        const workspace = "INSERT INTO workspaces (name, owner_user_id) VALUES ('Personal', $1)";
        const result = await client.query<{ id: string }>(user, [email]);
        const owner = result.rows[0]?.id;
        if (!owner) throw new Error('PostgreSQL did not generate a user ID');
        expect((await client.query(workspace, [owner])).rowCount).toBe(1);

        await rejects(user, [email], '23505');
        await rejects(user, [email.toUpperCase()], '23514');
        await rejects(workspace, [owner], '23505');
        await rejects(workspace, [randomUUID()], '23503');
        await rejects(workspace, [null], '23502');
        await rejects('DELETE FROM users WHERE id = $1', [owner], '23503');

        // Use a second user without a workspace to isolate the administrator FK.
        const second = await client.query<{ id: string }>(user, [randomUUID() + '@example.test']);
        const admin = second.rows[0]?.id;
        if (!admin) throw new Error('Missing administrator ID');
        const appoint = 'INSERT INTO instance_admin (user_id) VALUES ($1)';
        await client.query(appoint, [admin]);
        await rejects(appoint, [owner], '23505');
        await rejects(
          'INSERT INTO instance_admin (singleton, user_id) VALUES (false, $1)',
          [owner],
          '23514',
        );
        await rejects('DELETE FROM users WHERE id = $1', [admin], '23503');
      } finally {
        await client.query('ROLLBACK');
      }
    } finally {
      await client.end();
    }
  },
  15000,
);
