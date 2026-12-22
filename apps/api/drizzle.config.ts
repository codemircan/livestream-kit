import { defineConfig } from 'drizzle-kit';

// Generation is offline. Only the migration runner receives database credentials.
export const migrationsFolder = './drizzle';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: migrationsFolder,
});
