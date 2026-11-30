import { sql } from 'drizzle-orm';
import { users } from '../users/users.schema.js';
import { pushTokens } from './notifications.schema.js';

/**
 * 🔔 (D1): a push can reach this account: a phone registered its token, notifications are on, and the
 * account is neither disabled nor deleted. For a select that reads `users`.
 */
// The table names are written out: a select from one table drops them from its columns, and inside
// the subquery a bare `id` would be the token's.
export const canNotifySql = sql<boolean>`(${users}.notifications_enabled = 1 AND ${users}.disabled_at IS NULL AND ${users}.deleted_at IS NULL AND EXISTS (SELECT 1 FROM ${pushTokens} pt WHERE pt.user_id = ${users}.id))`.mapWith(
  (v: unknown) => Number(v) === 1,
);
