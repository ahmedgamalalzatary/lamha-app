import { Injectable, Logger } from '@nestjs/common';
import type { DeliveredBy } from '@tawsela/shared';

type Listener = (storeId: number, now: DeliveredBy) => Promise<void>;

/**
 * Tells the orders side that a store's "التوصيل بواسطة" was switched, so its waiting orders leave the
 * delivery men's phones or reach them. Catalog only tells: the orders module already imports it.
 */
@Injectable()
export class StoreDeliverySwitch {
  private readonly log = new Logger(StoreDeliverySwitch.name);
  private listener: Listener | null = null;

  listen(listener: Listener): void {
    this.listener = listener;
  }

  /** After the store is saved. Telling may fail on its own: the save stands. */
  async changed(storeId: number, was: DeliveredBy, now: DeliveredBy): Promise<void> {
    if (was === now) return;
    await this.listener?.(storeId, now).catch((err: unknown) => this.log.warn(`Store ${storeId} delivery switch not told: ${String(err)}`));
  }
}
