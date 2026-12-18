import { cashDue, type DriverOffer, type DriverOfferEvent, type LatLng, nearestFirst, type OrderStatus, pickupKm, type SendDetails } from '@tawsela/shared';
import { and, asc, eq, inArray, isNull, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { addresses, orderEvents, orderLines, type OrderRow, orders, stores, zones } from '@tawsela/db';
import type { Db } from '../../core/db/db.module.js';
import { locationOf } from '../catalog/store-view.js';

/** An order waiting for a delivery man: accepted by a store the app's captains deliver for, nobody on it yet. */
export const OFFER_STATUSES: OrderStatus[] = ['preparing', 'ready'];

export const storeZones = alias(zones, 'store_zones');
export const customerZones = alias(zones, 'customer_zones');

/** المنطقة an order goes to: where the admin moved it, a send's own zone, or its saved address's (`area`). */
export const areaOf = (order: Pick<OrderRow, 'movedZone' | 'sendToZone'>, area: string | null): string | null =>
  order.movedZone === null ? (order.sendToZone ?? area) : order.movedZone || null;

/** SQL order for the offers nearest his spot: those with a store point first, then by distance. */
function nearestOrder(spot: LatLng): SQL[] {
  const shrink = Math.cos((spot.lat * Math.PI) / 180);
  return [
    sql`(${orders.sendWhat} is not null or ${stores.lat} is null or ${stores.lng} is null)`,
    // "ابعت أي حاجة" has no store distance (its courier store is only a record): none, so oldest first.
    sql`case when ${orders.sendWhat} is null then pow(${stores.lat} - ${spot.lat}, 2) + pow((${stores.lng} - ${spot.lng}) * ${shrink}, 2) end`,
  ];
}

/**
 * The orders waiting for a delivery man that also match `only`, oldest first or, with his spot, the
 * nearest first. Each comes with its pickup point, for a phone that works out the distance itself.
 */
async function openOffers(db: Db, only: SQL, spot: LatLng | null): Promise<{ offer: DriverOffer; pickup: LatLng | null }[]> {
  const rows = await db
    .select({ order: orders, store: { name: stores.name, lat: stores.lat, lng: stores.lng, addressText: stores.addressText }, storeArea: storeZones.name, area: customerZones.name })
    .from(orders)
    .innerJoin(stores, eq(stores.id, orders.storeId))
    .leftJoin(storeZones, eq(storeZones.id, stores.zoneId))
    .leftJoin(addresses, eq(addresses.id, orders.addressId))
    .leftJoin(customerZones, eq(customerZones.id, addresses.zoneId))
    .where(and(inArray(orders.status, OFFER_STATUSES), eq(orders.mode, 'delivery'), isNull(orders.driverId), eq(stores.deliveredBy, 'platform'), only))
    // With his spot the nearest are picked before the limit (a flat-earth distance is enough to rank
    // them in a city); "ابعت أي حاجة" and stores with no point come after, oldest first.
    .orderBy(...(spot ? nearestOrder(spot) : []), asc(orders.id))
    .limit(50);
  if (!rows.length) return [];
  const ids = rows.map((r) => r.order.id);
  const counts = new Map<number, number>();
  const lines = await db.select({ orderId: orderLines.orderId, quantity: orderLines.quantity }).from(orderLines).where(inArray(orderLines.orderId, ids));
  for (const { orderId, quantity } of lines) counts.set(orderId, (counts.get(orderId) ?? 0) + quantity);
  const events = await db
    .select({ orderId: orderEvents.orderId, at: orderEvents.at })
    .from(orderEvents)
    .where(and(inArray(orderEvents.orderId, ids), eq(orderEvents.status, 'preparing')));
  const accepted = new Map(events.map((e) => [e.orderId, e.at]));
  return rows.map(({ order, store, storeArea, area }) => {
    // "ابعت أي حاجة" is picked up from a zone and a description, not the store's point.
    const pickup = order.sendWhat ? null : locationOf(store);
    return {
      pickup,
      offer: {
        id: order.id,
        code: String(100000 + order.id),
        // "ابعت أي حاجة" (L7 #18): picked up in its from-zone, dropped in its to-zone.
        store: { name: store.name, area: order.sendFromZone ?? storeArea, address: order.sendWhat ? null : store.addressText },
        area: areaOf(order, area),
        send: sendOf(order),
        count: counts.get(order.id) ?? 0,
        itemsTotal: order.itemsTotal,
        storeFromDriver: order.storeFromDriver,
        total: cashDue(order),
        deliveryFee: order.deliveryFee,
        distanceKm: order.distanceKm,
        pickupKm: pickupKm(spot, pickup),
        note: order.note,
        offeredAt: (accepted.get(order.id) ?? order.createdAt).toISOString(),
      },
    };
  });
}

/** The offers list of one delivery man: `only` leaves out those he skipped. */
export async function listOffers(db: Db, only: SQL, spot: LatLng | null): Promise<DriverOffer[]> {
  const offers = (await openOffers(db, only, spot)).map((o) => o.offer);
  return spot ? nearestFirst(offers) : offers;
}

/** One order as the live event tells it; null when it no longer waits for a delivery man. */
export async function offerEvent(db: Db, orderId: number): Promise<DriverOfferEvent | null> {
  const [open] = await openOffers(db, eq(orders.id, orderId), null);
  return open ? { id: orderId, ...open } : null;
}

/** "ابعت أي حاجة" (L7 #18): the places and the item, as they read when placed. */
export function sendOf(row: OrderRow): SendDetails | null {
  if (row.sendWhat === null || row.sendSize === null) return null;
  return {
    from: { zone: row.sendFromZone ?? '', text: row.sendFromText ?? '' },
    to: { zone: row.sendToZone ?? '', text: row.sendToText ?? '' },
    what: row.sendWhat,
    size: row.sendSize,
  };
}
