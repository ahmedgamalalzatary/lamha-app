import { Injectable } from '@nestjs/common';
import { gameBags, gameSettings, gameStamps, orderEvents, orders, type Tx } from '@tawsela/db';
import { type AdminGameSettings, cairoDayRange, GAME_DEFAULTS, type GameSettings, type GameWin, gameWeekDays } from '@tawsela/shared';
import { and, count, countDistinct, eq, gte, inArray, lt, sql, sum } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';

const ROW = 1;

/** وصّلها's setting row, each customer's stamps (a day each) and bags (a week each). */
@Injectable()
export class GameRepository {
  constructor(@InjectDb() private readonly db: Db) {}

  async settings(): Promise<GameSettings> {
    const [row] = await this.db.select().from(gameSettings).where(eq(gameSettings.id, ROW));
    if (row) return { enabled: row.enabled, stampsNeeded: row.stampsNeeded, needsOrder: row.needsOrder, prizes: row.prizes ?? GAME_DEFAULTS.prizes };
    // The migration inserts the row; a database without it gets the defaults.
    await this.db.insert(gameSettings).values({ id: ROW }).onDuplicateKeyUpdate({ set: { id: ROW } });
    return this.settings();
  }

  async update(change: Partial<GameSettings>): Promise<GameSettings> {
    await this.settings();
    const set = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) as Partial<GameSettings>;
    if (Object.keys(set).length) await this.db.update(gameSettings).set(set).where(eq(gameSettings.id, ROW));
    return this.settings();
  }

  /** A customer's stamps on these days, oldest first. */
  async stamps(userId: number, days: string[], tx: Db | Tx = this.db): Promise<{ day: string; seconds: number }[]> {
    const rows = await tx
      .select({ day: gameStamps.day, seconds: gameStamps.seconds })
      .from(gameStamps)
      .where(and(eq(gameStamps.userId, userId), inArray(gameStamps.day, days)));
    return rows.sort((a, b) => a.day.localeCompare(b.day));
  }

  /** Stamps a day; a day already stamped keeps its first time. */
  async stamp(userId: number, day: string, seconds: number): Promise<void> {
    await this.db.insert(gameStamps).values({ userId, day, seconds }).onDuplicateKeyUpdate({ set: { seconds: sql`${gameStamps.seconds}` } });
  }

  async bag(userId: number, week: string): Promise<GameWin | null> {
    const [row] = await this.db
      .select({ kind: gameBags.kind, amount: gameBags.amount })
      .from(gameBags)
      .where(and(eq(gameBags.userId, userId), eq(gameBags.week, week)));
    return row ?? null;
  }

  /** Inside the bag's transaction: a locking read sees a bag another request just opened. */
  async bagTaken(tx: Tx, userId: number, week: string): Promise<boolean> {
    const [row] = await tx
      .select({ week: gameBags.week })
      .from(gameBags)
      .where(and(eq(gameBags.userId, userId), eq(gameBags.week, week)))
      .for('share');
    return !!row;
  }

  async addBag(tx: Tx, userId: number, week: string, prize: GameWin): Promise<void> {
    await tx.insert(gameBags).values({ userId, week, ...prize });
  }

  /** An order of the customer's still delivered, delivered within the week (Cairo, Saturday to Friday). */
  async ordered(userId: number, week: string, tx: Db | Tx = this.db): Promise<boolean> {
    const days = gameWeekDays(week);
    const { from, to } = cairoDayRange(days[0]!, days[6]!);
    const [row] = await tx
      .select({ id: orders.id })
      .from(orders)
      .innerJoin(orderEvents, and(eq(orderEvents.orderId, orders.id), eq(orderEvents.status, 'delivered')))
      .where(and(eq(orders.customerId, userId), eq(orders.status, 'delivered'), gte(orderEvents.at, from), lt(orderEvents.at, to)))
      .limit(1);
    return !!row;
  }

  /** The week so far: who played, the stamps, the bags and what they paid. */
  async week(week: string): Promise<AdminGameSettings['week']> {
    const days = gameWeekDays(week);
    const [played] = await this.db
      .select({ players: countDistinct(gameStamps.userId), stamps: count() })
      .from(gameStamps)
      .where(inArray(gameStamps.day, days));
    const paid = await this.db
      .select({ kind: gameBags.kind, bags: count(), amount: sum(gameBags.amount) })
      .from(gameBags)
      .where(eq(gameBags.week, week))
      .groupBy(gameBags.kind);
    const of = (kind: GameWin['kind']) => paid.find((p) => p.kind === kind);
    return {
      start: week,
      players: played?.players ?? 0,
      stamps: played?.stamps ?? 0,
      bags: paid.reduce((n, p) => n + p.bags, 0),
      points: Number(of('points')?.amount ?? 0),
      wallet: Number(of('wallet')?.amount ?? 0),
    };
  }
}
