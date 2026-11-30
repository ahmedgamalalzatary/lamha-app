import type { OwnRecord, RecordKind } from '@tawsela/shared';
import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../core/db/db.module.js';
import { inPeriod } from '../reports/report-period.js';
import { regulations, rewardRecords } from './regulations.schema.js';

const cents = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;
const codeOf = (id: number) => String(100000 + id);
const OWN_LIMIT = 200;

/** One courier's records (`eq(rewardRecords.driverId, …)`) or one store's, maybe in a period. */
export type RecordsOf = SQL | undefined;

/**
 * D5: the rewards and penalties a courier (فواتيري) or a supplier (its statement) sees: the totals
 * over every record matched, and the newest 200.
 */
export async function ownRecords(db: Db, where: RecordsOf): Promise<{ rewards: number; penalties: number; list: OwnRecord[] }> {
  const [sums] = await db
    .select({
      rewards: sql<string | null>`sum(case when ${rewardRecords.kind} = 'reward' then ${rewardRecords.amount} else 0 end)`,
      penalties: sql<string | null>`sum(case when ${rewardRecords.kind} = 'penalty' then ${rewardRecords.amount} else 0 end)`,
    })
    .from(rewardRecords)
    .where(where);
  const rows = await db
    .select({ r: rewardRecords, regulation: regulations.name })
    .from(rewardRecords)
    .innerJoin(regulations, eq(regulations.id, rewardRecords.regulationId))
    .where(where)
    .orderBy(desc(rewardRecords.createdAt), desc(rewardRecords.id))
    .limit(OWN_LIMIT);
  return {
    rewards: cents(sums?.rewards),
    penalties: cents(sums?.penalties),
    list: rows.map(({ r, regulation }) => ({
      id: r.id,
      kind: r.kind as RecordKind,
      regulation,
      amount: r.amount,
      reason: r.reason,
      order: r.orderId === null ? null : { id: r.orderId, code: codeOf(r.orderId) },
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

/** A store's records added in the period. */
export const storeRecordsIn = (storeId: number, range: { from: Date; to: Date }): SQL => and(eq(rewardRecords.storeId, storeId), inPeriod(rewardRecords.createdAt, range))!;
