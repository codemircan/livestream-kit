import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import * as schema from '../src/database/schema.js';

const {
  generateDrizzleJson,
  generateMigration,
}: {
  generateDrizzleJson(tables: object): { tables: Record<string, unknown> };
  generateMigration(before: object, after: object): Promise<string[]>;
} = createRequire(import.meta.url)('drizzle-kit/api');

const current = generateDrizzleJson(schema);
const primaryKey = { type: 'uuid', primaryKey: true, notNull: true, default: 'gen_random_uuid()' };
const timestamp = { type: 'timestamp with time zone', notNull: true, default: 'now()' };

describe('account and workspace schema', () => {
  it('stores only the password hash and allows verification to be pending', () => {
    const users = current.tables['public.users'];
    expect(users).toMatchObject({
      columns: {
        id: primaryKey,
        email: { type: 'text', notNull: true },
        password_hash: { type: 'text', notNull: true },
        email_verified_at: { type: 'timestamp with time zone', notNull: false },
        created_at: timestamp,
        updated_at: timestamp,
      },
    });
    expect(users).not.toHaveProperty('columns.password');
  });

  it('normalizes bound emails and requires a unique canonical address', () => {
    for (const email of ['  Alice+Kit@Example.TEST\t', 'alice+kit@example.test']) {
      expect(schema.users.email.mapToDriverValue(email)).toBe('alice+kit@example.test');
    }
    expect(current.tables['public.users']).toMatchObject({
      uniqueConstraints: { users_email_unique: { columns: ['email'] } },
      checkConstraints: { users_email_normalized: { value: expect.stringContaining('lower(') } },
    });
  });

  it('requires a unique existing owner and restricts deletion of referenced users', () => {
    expect(current.tables['public.workspaces']).toMatchObject({
      columns: {
        id: primaryKey,
        name: { type: 'text', notNull: true },
        owner_user_id: { type: 'uuid', notNull: true },
        created_at: timestamp,
        updated_at: timestamp,
      },
      uniqueConstraints: { workspaces_owner_user_id_unique: { columns: ['owner_user_id'] } },
      foreignKeys: {
        workspaces_owner_user_id_users_id_fk: {
          columnsFrom: ['owner_user_id'],
          tableTo: 'users',
          columnsTo: ['id'],
          onDelete: 'restrict',
        },
      },
    });
  });

  it('refreshes only the update timestamp on Drizzle updates', () => {
    for (const table of [schema.users, schema.workspaces]) {
      expect(table.createdAt.onUpdateFn).toBeUndefined();
      expect(table.updatedAt.onUpdateFn?.()).toBeInstanceOf(Date);
    }
  });

  it('allows one permanent administrator reference with a required, protected user', () => {
    expect(current.tables['public.instance_admin']).toMatchObject({
      columns: {
        singleton: { type: 'boolean', primaryKey: true, default: true, notNull: true },
        user_id: { type: 'uuid', notNull: true },
      },
      checkConstraints: {
        instance_admin_singleton: { value: '"instance_admin"."singleton" = true' },
      },
      foreignKeys: {
        instance_admin_user_id_users_id_fk: {
          columnsFrom: ['user_id'],
          tableTo: 'users',
          columnsTo: ['id'],
          onDelete: 'restrict',
        },
      },
    });
  });

  it('matches the journal, snapshots and regenerated SQL', async () => {
    const read = (path: string) =>
      readFileSync(new URL('../drizzle/' + path, import.meta.url), 'utf8');
    const journal = JSON.parse(read('meta/_journal.json'));
    expect(journal.entries[0]).toMatchObject({ idx: 0, tag: '0000_users_and_workspaces' });
    const initial = JSON.parse(read('meta/0000_snapshot.json'));
    expect(Object.keys(initial.tables).sort()).toEqual(['public.users', 'public.workspaces']);
    const statements = await generateMigration(generateDrizzleJson({}), initial);
    const sql = read('0000_users_and_workspaces.sql').replaceAll('\r\n', '\n');
    expect(sql.trim()).toBe(statements.join('--> statement-breakpoint\n').trim());
    expect(journal.entries[1]).toMatchObject({ idx: 1, tag: '0001_instance_admin' });
    const admin = JSON.parse(read('meta/0001_snapshot.json'));
    expect(admin.prevId).toBe(initial.id);
    const adminStatements = await generateMigration(initial, admin);
    expect(read('0001_instance_admin.sql').replaceAll('\r\n', '\n').trim()).toBe(
      adminStatements.join('--> statement-breakpoint\n').trim(),
    );
    const latest = String(journal.entries.length - 1).padStart(4, '0');
    const snapshot = JSON.parse(read('meta/' + latest + '_snapshot.json'));
    expect(current.tables).toEqual(snapshot.tables);
    expect(await generateMigration(snapshot, current)).toEqual([]);
  });
});
