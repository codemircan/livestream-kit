import { createRequire } from 'node:module';

// Same Drizzle 0.45 declaration boundary as driver.ts. Keep the schema on the
// real builders and check the resulting tables and SQL against Drizzle Kit.
interface Builder {
  notNull(): this;
  unique(): this;
}

interface UuidBuilder extends Builder {
  primaryKey(): this;
  defaultRandom(): this;
  references(column: () => Column, actions: { onDelete: 'restrict' }): this;
}

interface TimestampBuilder extends Builder {
  defaultNow(): this;
  $onUpdate(value: () => Date): this;
}

interface Column {
  readonly name: string;
  mapToDriverValue(value: unknown): unknown;
  readonly onUpdateFn?: () => unknown;
}

type Columns<T> = { [K in keyof T]: Column };

const load = createRequire(import.meta.url);
export const {
  sql,
}: {
  sql(parts: TemplateStringsArray, ...columns: Column[]): unknown;
} = load('drizzle-orm');

export const {
  boolean,
  check,
  customType,
  pgTable,
  text,
  timestamp,
  uuid,
}: {
  boolean(name: string): { default(value: boolean): { primaryKey(): Builder } };
  check(name: string, predicate: unknown): unknown;
  customType(config: {
    dataType(): string;
    toDriver(value: string): string;
  }): (name: string) => Builder;
  pgTable<T extends Record<string, Builder>>(
    name: string,
    columns: T,
    constraints?: (table: Columns<T>) => unknown[],
  ): Columns<T>;
  text(name: string): Builder;
  timestamp(name: string, options: { withTimezone: boolean }): TimestampBuilder;
  uuid(name: string): UuidBuilder;
} = load('drizzle-orm/pg-core');
