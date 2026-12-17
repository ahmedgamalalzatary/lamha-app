import { notifications, users } from '@tawsela/db';
import type { JobHandler } from '@tawsela/jobs';
import type { Deliverer } from '@tawsela/notify';
import { and, inArray, isNull } from 'drizzle-orm';

/**
 * D13: each customer's own filled-in notice. The rows go in one transaction with the chunk's done
 * mark, through the same live-account filter; the pushes follow, each with its own title and body.
 */
export function outreachHandler(deliverer: Deliverer): JobHandler<'outreach'> {
  return {
    type: 'outreach',
    async persist(tx, payload, items) {
      if (!items.length) return;
      const wanted = items.map((item) => item.userId);
      const live = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, wanted), isNull(users.deletedAt), isNull(users.disabledAt)));
      const liveIds = new Set(live.map((row) => row.id));
      const rows = items.filter((item) => liveIds.has(item.userId)).map((item) => ({ userId: item.userId, kind: 'campaign' as const, title: item.title, body: item.body, path: payload.path }));
      if (rows.length) await tx.insert(notifications).values(rows);
    },
    async after(payload, items) {
      const notices = new Map(items.map((item) => [item.userId, { kind: 'campaign' as const, title: item.title, body: item.body }]));
      await deliverer.deliver(
        items.map((item) => item.userId),
        (_locale, userId) => notices.get(userId) ?? null,
        { path: payload.path, keep: false },
      );
    },
  };
}
