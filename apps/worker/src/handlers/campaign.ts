import { notifications, users } from '@tawsela/db';
import type { JobHandler } from '@tawsela/jobs';
import type { Deliverer } from '@tawsela/notify';
import { sql } from 'drizzle-orm';

/**
 * الإشعارات التفاعلية (D1): one row per live customer in the frozen chunk, then one push each.
 * The rows and the chunk's done mark share the transaction (exactly once); pushes go after it
 * (at most once). An account deleted or disabled after the send is skipped without breaking the chunk.
 */
export function campaignHandler(deliverer: Deliverer): JobHandler<'campaign'> {
  return {
    type: 'campaign',
    async persist(tx, payload, items) {
      if (!items.length) return;
      await tx.execute(sql`
        INSERT INTO ${notifications} (user_id, kind, title, body, path)
        SELECT u.id, 'campaign', ${payload.title}, ${payload.body}, ${payload.path}
        FROM ${users} u
        WHERE u.id IN (${sql.join(
          items.map((id) => sql`${id}`),
          sql`, `,
        )})
          AND u.deleted_at IS NULL AND u.disabled_at IS NULL`);
    },
    async after(payload, items) {
      await deliverer.deliver(items, () => ({ kind: 'campaign', title: payload.title, body: payload.body }), { path: payload.path, keep: false });
    },
  };
}
