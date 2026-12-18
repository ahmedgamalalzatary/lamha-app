import type { QueryClient } from '@tanstack/react-query';
import { type DriverOffer, type DriverOfferEvent, type DriverShiftState, nearestFirst, pickupKm } from '@tawsela/shared';
import { changeLive, rereadLive } from '@/core/api/live-lists';
import { driverKey } from './driver';
import { phoneSpot } from './spot';

/** Offers told gone, so one that goes while its distance is worked out never shows. */
const gone = new Set<number>();

const offersKey = (driverId: number) => [...driverKey, driverId, 'offers'];

/**
 * offer.new: the event carries the offer, so it goes on the list as it is. Reading shift, offers and
 * orders again on every phone for every offer was 40% of all requests (load test 11). The server tells
 * only men on shift and not blocked: a phone that thinks otherwise is behind (the admin started his
 * shift, his block ended) and reads everything. An older server sends only the id.
 */
export async function offerArrived(queries: QueryClient, driverId: number, event: Pick<DriverOfferEvent, 'id'> & Partial<DriverOfferEvent>): Promise<void> {
  const shift = queries.getQueryData<DriverShiftState>([...driverKey, driverId, 'shift']);
  if (shift?.status !== 'on' || shift.blockedUntil) return queries.invalidateQueries({ queryKey: driverKey });
  const { id, offer, pickup = null } = event;
  if (!offer) return rereadLive(queries, offersKey(driverId));
  gone.delete(id);
  const spot = pickup && (await phoneSpot());
  if (gone.has(id)) return;
  const shown = { ...offer, pickupKm: pickupKm(spot, pickup) };
  changeLive<DriverOffer[]>(queries, offersKey(driverId), (list) => nearestFirst([...list.filter((o) => o.id !== id), shown]));
}

/** offer.gone: taken by someone or cancelled; it leaves the list. */
export function offerGone(queries: QueryClient, driverId: number, id: number): void {
  gone.add(id);
  changeLive<DriverOffer[]>(queries, offersKey(driverId), (list) => (list.some((o) => o.id === id) ? list.filter((o) => o.id !== id) : list));
}
