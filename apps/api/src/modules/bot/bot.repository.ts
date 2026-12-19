import { Injectable } from '@nestjs/common';
import { botSettings, botUsage } from '@tawsela/db';
import type { AdminBotSettings, BotSettings } from '@tawsela/shared';
import { and, count, eq, gt, lt, sql, sum } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';

const ROW = 1;

/** مساعد وصّل's setting row and each customer's count of questions a Cairo day: never the chat itself. */
@Injectable()
export class BotRepository {
  constructor(@InjectDb() private readonly db: Db) {}

  async settings(): Promise<BotSettings> {
    const [row] = await this.db.select().from(botSettings).where(eq(botSettings.id, ROW));
    if (row) return { enabled: row.enabled, dailyLimit: row.dailyLimit };
    // The migration inserts the row; a database without it gets the defaults.
    await this.db.insert(botSettings).values({ id: ROW }).onDuplicateKeyUpdate({ set: { id: ROW } });
    return this.settings();
  }

  /** The admin's change (E2); the row exists after settings(). */
  async update(change: Partial<BotSettings>): Promise<BotSettings> {
    await this.settings();
    const set = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) as Partial<BotSettings>;
    if (Object.keys(set).length) await this.db.update(botSettings).set(set).where(eq(botSettings.id, ROW));
    return this.settings();
  }

  /** A day's questions and the customers who asked them; a row left at 0 (its question failed) is no one. */
  async usage(day: string): Promise<AdminBotSettings['today']> {
    const [row] = await this.db
      .select({ questions: sum(botUsage.count), customers: count() })
      .from(botUsage)
      .where(and(eq(botUsage.day, day), gt(botUsage.count, 0)));
    return { questions: Number(row?.questions ?? 0), customers: row?.customers ?? 0 };
  }

  /**
   * Takes one of today's questions in one statement, so questions sent at the same moment cannot all
   * slip under the limit. False when none is left.
   */
  async take(userId: number, day: string, limit: number): Promise<boolean> {
    await this.db.insert(botUsage).values({ userId, day, count: 0 }).onDuplicateKeyUpdate({ set: { count: sql`${botUsage.count}` } });
    const [res] = await this.db
      .update(botUsage)
      .set({ count: sql`${botUsage.count} + 1` })
      .where(and(eq(botUsage.userId, userId), eq(botUsage.day, day), lt(botUsage.count, limit)));
    return res.affectedRows === 1;
  }

  /** Gives back a question the bot failed to answer. */
  async giveBack(userId: number, day: string): Promise<void> {
    await this.db
      .update(botUsage)
      .set({ count: sql`${botUsage.count} - 1` })
      .where(and(eq(botUsage.userId, userId), eq(botUsage.day, day), gt(botUsage.count, 0)));
  }
}
