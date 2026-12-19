import { Injectable } from '@nestjs/common';
import { botSettings, botUsage } from '@tawsela/db';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';

const ROW = 1;

export interface BotSettings {
  enabled: boolean;
  dailyLimit: number;
}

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
