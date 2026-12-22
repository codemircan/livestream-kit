import { boolean, check, customType, pgTable, sql, text, timestamp, uuid } from './pg-core.js';

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

// Apply the same normalization to Drizzle writes and bound email lookups.
const emailAddress = customType({
  dataType: () => 'text',
  toDriver: normalizeEmail,
});

function timestamps() {
  return {
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .defaultNow()
      .notNull()
      .$onUpdate(() => new Date()),
  };
}

export const users = pgTable(
  'users',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    email: emailAddress('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    check(
      'users_email_normalized',
      sql`${table.email} = lower(${table.email}) AND ${table.email} <> '' AND ${table.email} !~ '^[[:space:]]|[[:space:]]$'`,
    ),
  ],
);

export const workspaces = pgTable('workspaces', {
  id: uuid('id').defaultRandom().primaryKey(),
  name: text('name').notNull(),
  ownerUserId: uuid('owner_user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'restrict' }),
  ...timestamps(),
});

// The only legal primary key is true. This row is both the setup lock and
// the administrator identity, independent of workspace or email changes.
export const instanceAdmin = pgTable(
  'instance_admin',
  {
    singleton: boolean('singleton').default(true).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
  },
  (table) => [check('instance_admin_singleton', sql`${table.singleton} = true`)],
);
