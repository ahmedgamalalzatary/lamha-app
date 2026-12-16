import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { and, eq, exists, inArray, isNull, lte, sql } from 'drizzle-orm';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import { orderEvents, orders } from '../orders/orders.schema.js';
import { AdminAlertsService } from './alerts.service.js';

const BATCH = 200;
const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);

/**
 * Order problems nothing else notices (A2, item 6.1), every minute, each order once:
 * - a store that has not accepted an order within the minutes set (default 5);
 * - a platform delivery with no delivery man the minutes set (default 10) after it started preparing
 *   (or was ready, like "ابعت أي حاجة").
 */
@Injectable()
export class OrderAlertsWatcher {
  private readonly log = new Logger(OrderAlertsWatcher.name);

  constructor(
    @InjectDb() private readonly db: Db,
    private readonly alerts: AdminAlertsService,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async watch(): Promise<void> {
    const { storeAcceptMinutes, driverWaitMinutes } = await this.alerts.settings();
    await this.storeLate(storeAcceptMinutes);
    await this.noDriver(driverWaitMinutes);
  }

  private async storeLate(minutes: number): Promise<void> {
    const due = await this.db
      .select({ id: orders.id, store: stores.name })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(and(eq(orders.status, 'pending_review'), isNull(orders.storeLateAlertedAt), lte(orders.createdAt, minutesAgo(minutes))))
      .limit(BATCH);
    for (const { id, store } of due) {
      // Marked first, so two servers (or a slow minute) never ring twice for it.
      const [marked] = await this.db.update(orders).set({ storeLateAlertedAt: new Date() }).where(and(eq(orders.id, id), isNull(orders.storeLateAlertedAt)));
      if (marked.affectedRows) await this.alerts.storeLate(id, store, minutes).catch((err: unknown) => this.log.warn(`Order ${id}: late store alert failed: ${String(err)}`));
    }
  }

  private async noDriver(minutes: number): Promise<void> {
    const started = this.db
      .select({ one: sql`1` })
      .from(orderEvents)
      .where(and(eq(orderEvents.orderId, orders.id), inArray(orderEvents.status, ['preparing', 'ready']), lte(orderEvents.at, minutesAgo(minutes))));
    const due = await this.db
      .select({ id: orders.id, store: stores.name })
      .from(orders)
      .innerJoin(stores, eq(stores.id, orders.storeId))
      .where(
        and(
          inArray(orders.status, ['preparing', 'ready']),
          eq(orders.mode, 'delivery'),
          eq(stores.deliveredBy, 'platform'),
          isNull(orders.driverId),
          isNull(orders.noDriverAlertedAt),
          exists(started),
        ),
      )
      .limit(BATCH);
    for (const { id, store } of due) {
      const [marked] = await this.db.update(orders).set({ noDriverAlertedAt: new Date() }).where(and(eq(orders.id, id), isNull(orders.noDriverAlertedAt)));
      if (marked.affectedRows) await this.alerts.noDriver(id, store, minutes).catch((err: unknown) => this.log.warn(`Order ${id}: no driver alert failed: ${String(err)}`));
    }
  }
}
