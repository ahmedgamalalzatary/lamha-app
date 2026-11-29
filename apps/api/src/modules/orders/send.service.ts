import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { type AdminSendPrices, pairOf, type SendOptions, type SendPrice, type SendPriceInput } from '@tawsela/shared';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { ApiException } from '../../common/api-exception.js';
import { type Db, InjectDb } from '../../core/db/db.module.js';
import { zones } from '../addresses/addresses.schema.js';
import type { Tx } from '../catalog/catalog.repository.js';
import { type StoreRow, stores } from '../catalog/catalog.schema.js';
import { storeIsOpen } from '../catalog/store-view.js';
import { sendPrices } from './orders.schema.js';

/**
 * "ابعت أي حاجة" (L7 #18): the admin's zone-to-zone prices and the store that carries the orders. The
 * orders hang on the first switched-on "اطلب دليفري" store the app's riders deliver for: switching it
 * off or closing it stops the service, and its hours are the service's.
 */
@Injectable()
export class SendService {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The store the orders go through, or null when the service is off. */
  async courier(tx: Db | Tx = this.db): Promise<StoreRow | null> {
    const [store] = await tx
      .select()
      .from(stores)
      .where(and(eq(stores.vertical, 'courier'), eq(stores.active, true), eq(stores.deliveredBy, 'platform')))
      .orderBy(asc(stores.id))
      .limit(1);
    return store ?? null;
  }

  async options(): Promise<SendOptions> {
    const store = await this.courier();
    const on = await this.db.select({ id: zones.id, name: zones.name }).from(zones).where(eq(zones.active, true)).orderBy(asc(zones.id));
    const ids = new Set(on.map((z) => z.id));
    const prices = (await this.prices()).filter((p) => ids.has(p.zoneA) && ids.has(p.zoneB));
    return { open: store !== null && storeIsOpen(store, new Date()), zones: on, prices };
  }

  /** The price between two switched-on zones, with their names; null when the pair has none. */
  async priceOf(tx: Tx, from: number, to: number): Promise<{ price: number; from: string; to: string } | null> {
    const named = await tx.select({ id: zones.id, name: zones.name, active: zones.active }).from(zones).where(inArray(zones.id, [from, to]));
    const zoneOf = (id: number) => named.find((z) => z.id === id && z.active);
    const a = zoneOf(from);
    const b = zoneOf(to);
    if (!a || !b) return null;
    const { zoneA, zoneB } = pairOf(from, to);
    const [row] = await tx.select({ price: sendPrices.price }).from(sendPrices).where(and(eq(sendPrices.zoneA, zoneA), eq(sendPrices.zoneB, zoneB)));
    return row ? { price: row.price, from: a.name, to: b.name } : null;
  }

  async adminTable(): Promise<AdminSendPrices> {
    const all = await this.db.select({ id: zones.id, name: zones.name, active: zones.active }).from(zones).orderBy(asc(zones.id));
    return { zones: all, prices: await this.prices() };
  }

  /** Sets or takes off one pair's price; gives back the pair's names for the log. */
  async setPrice(input: SendPriceInput): Promise<string> {
    const { zoneA, zoneB } = pairOf(input.zoneA, input.zoneB);
    const named = await this.db.select({ id: zones.id, name: zones.name }).from(zones).where(inArray(zones.id, [zoneA, zoneB]));
    const a = named.find((z) => z.id === zoneA);
    const b = named.find((z) => z.id === zoneB);
    if (!a || !b) throw new NotFoundException('No zone has this id');
    if (input.price === null) {
      await this.db.delete(sendPrices).where(and(eq(sendPrices.zoneA, zoneA), eq(sendPrices.zoneB, zoneB)));
    } else {
      await this.db.insert(sendPrices).values({ zoneA, zoneB, price: input.price }).onDuplicateKeyUpdate({ set: { price: input.price } });
    }
    return `${a.name} ↔ ${b.name}`;
  }

  private async prices(): Promise<SendPrice[]> {
    return this.db
      .select({ zoneA: sendPrices.zoneA, zoneB: sendPrices.zoneB, price: sendPrices.price })
      .from(sendPrices)
      .orderBy(asc(sendPrices.zoneA), asc(sendPrices.zoneB));
  }
}

export const sendOff = () => new ApiException(HttpStatus.CONFLICT, 'SEND_OFF', '"ابعت أي حاجة" is not available now');
export const noSendPrice = () => new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, 'SEND_NO_PRICE', 'Sending between these zones is not available');
