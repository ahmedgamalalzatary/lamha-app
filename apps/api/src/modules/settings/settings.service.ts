import { HttpStatus, Injectable } from '@nestjs/common';
import { type DeliverySettings, type DeliveryTier, type DeliveryTiersSettings, tiersProblem } from '@tawsela/shared';
import { asc, count, eq, sql } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { stores } from '../catalog/catalog.schema.js';
import type { Tx } from '../catalog/catalog.repository.js';
import { deliverySettings, type DeliverySettingsRow, type DeliveryTierRow, deliveryTiers } from './settings.schema.js';

const ROW = 1;

const toSettings = (row: DeliverySettingsRow): DeliverySettings => ({
  baseFee: row.baseFee,
  baseKm: row.baseKm,
  perKm: row.perKm,
  payoutOption: row.payoutOption,
  appPercent: row.appPercent,
});

const toTier = (r: DeliveryTierRow): DeliveryTier => ({
  fromKm: r.fromKm,
  toKm: r.toKm,
  driverAmount: r.driverAmount,
  clientFee: r.clientFee,
  serviceFee: r.serviceFee,
  discount: r.discount,
});

/** الإعدادات › رسوم التوصيل والدفع (§8.7): the one row the migration made; C1's distance table. */
@Injectable()
export class SettingsService {
  constructor(@InjectDb() private readonly db: Db) {}

  async delivery(tx: Db | Tx = this.db): Promise<DeliverySettings> {
    const [row] = await tx.select().from(deliverySettings).where(eq(deliverySettings.id, ROW));
    // The migration inserts the row; a database without it gets the defaults back.
    if (!row) {
      await tx.insert(deliverySettings).values({ id: ROW }).onDuplicateKeyUpdate({ set: { id: ROW } });
      // A locking read sees the row another request may have just added; a plain read inside a
      // transaction keeps its old snapshot, misses it and would loop for ever.
      const [added] = await tx.select().from(deliverySettings).where(eq(deliverySettings.id, ROW)).for('share');
      return toSettings(added!);
    }
    return toSettings(row);
  }

  async updateDelivery(change: Partial<DeliverySettings>): Promise<DeliverySettings> {
    await this.delivery();
    if (Object.keys(change).length) await this.db.update(deliverySettings).set(change).where(eq(deliverySettings.id, ROW));
    return this.delivery();
  }

  // جدول مسافات التوصيل (C1).

  /** The rows in order; empty until the admin saves some. */
  async tiers(tx: Db | Tx = this.db): Promise<DeliveryTier[]> {
    const rows = await tx.select().from(deliveryTiers).orderBy(asc(deliveryTiers.sort), asc(deliveryTiers.id));
    return rows.map(toTier);
  }

  async tiersSettings(): Promise<DeliveryTiersSettings> {
    const [counted] = await this.db.select({ total: count(), on: sql<number>`coalesce(sum(${stores.usesTiers}), 0)` }).from(stores);
    return { tiers: await this.tiers(), storesOn: Number(counted?.on ?? 0), storesTotal: counted?.total ?? 0 };
  }

  /** The whole table at once: 400 DELIVERY_TIERS names the first bad row (1 for the first). */
  async saveTiers(tiers: DeliveryTier[]): Promise<DeliveryTiersSettings> {
    const bad = tiersProblem(tiers);
    if (bad) throw new ApiException(HttpStatus.BAD_REQUEST, 'DELIVERY_TIERS', `The table's row ${bad.row + 1} is not right (${bad.problem})`);
    await this.db.transaction(async (tx) => {
      await tx.delete(deliveryTiers);
      if (tiers.length) await tx.insert(deliveryTiers).values(tiers.map((t, i) => ({ ...t, sort: i + 1 })));
    });
    return this.tiersSettings();
  }

  /** "تفعيل لكل المتاجر" / "إلغاء التفعيل لكل المتاجر". */
  async tiersForAllStores(on: boolean): Promise<DeliveryTiersSettings> {
    await this.db.update(stores).set({ usesTiers: on });
    return this.tiersSettings();
  }
}
