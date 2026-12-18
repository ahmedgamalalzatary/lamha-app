import type { QueryClient } from '@tanstack/react-query';
import { type DriverOffer, type DriverOfferEvent, type DriverShiftState, nearestFirst, pickupKm } from '@tawsela/shared';
import { driverKey } from './driver';
import { phoneSpot } from './spot';

/** Offers told gone, so one that goes while its distance is worked out never shows. */
const gone = new Set<number>();

const offersKey = (driverId: number) => [...driverKey, driverId, 'offers'];

/**
 * A change to the offers on screen, with no request. Not while the list is being read (or before the
 * first read): that answer may be older than the change, so the list is read again instead.
 */
function change(queries: QueryClient, driverId: number, next: (list: DriverOffer[]) => DriverOffer[]): void {
  const queryKey = offersKey(driverId);
  const list = queries.getQueryData<DriverOffer[]>(queryKey);
  if (!list || queries.isFetching({ queryKey })) void queries.invalidateQueries({ queryKey });
  else queries.setQueryData(queryKey, next(list));
}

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
  if (!offer) return queries.invalidateQueries({ queryKey: offersKey(driverId) });
  gone.delete(id);
  const spot = pickup && (await phoneSpot());
  if (gone.has(id)) return;
  const shown = { ...offer, pickupKm: pickupKm(spot, pickup) };
  change(queries, driverId, (list) => nearestFirst([...list.filter((o) => o.id !== id), shown]));
}

/** offer.gone: taken by someone or cancelled; it leaves the list. */
export function offerGone(queries: QueryClient, driverId: number, id: number): void {
  gone.add(id);
  change(queries, driverId, (list) => (list.some((o) => o.id === id) ? list.filter((o) => o.id !== id) : list));
}
