import { check, customType, pgTable, sql, text, timestamp, uuid } from './pg-core.js';

// Apply the same normalization to Drizzle writes and bound email lookups.
const emailAddress = customType({
  dataType: () => 'text',
  toDriver: (value) => value.trim().toLowerCase(),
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
