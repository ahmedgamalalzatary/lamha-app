import { APP_PLATFORMS } from '@tawsela/shared';
import { int, mysqlEnum, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';

/** الإعدادات › إصدار التطبيق (L13): one row per platform; the migration inserts both asking nobody. */
export const appVersions = mysqlTable('app_versions', {
  platform: mysqlEnum('platform', APP_PLATFORMS).primaryKey(),
  minBuild: int('min_build', { unsigned: true }).notNull().default(1),
  latestBuild: int('latest_build', { unsigned: true }).notNull().default(1),
  storeUrl: varchar('store_url', { length: 500 }).notNull().default(''),
  updatedAt: timestamp('updated_at').notNull().defaultNow().onUpdateNow(),
});
