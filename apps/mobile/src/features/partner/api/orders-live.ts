import type { QueryClient, QueryKey } from '@tanstack/react-query';
import { ORDER_STATUSES, type OrderStatus, type PartnerOrder, type PartnerOrderCounts, type PartnerOrderStatusEvent } from '@tawsela/shared';
import { changeLive, rereadLive } from '@/core/api/live-lists';

// The store's lists change from the live event itself. Reading them all again on every event was the
// biggest cost of the real-day test (load test v7b). `base` is the key every one of them starts with.

const listKey = (base: QueryKey, status: OrderStatus) => [...base, 'list', status];
const cards = (queries: QueryClient, base: QueryKey, status: OrderStatus) => queries.getQueryData<PartnerOrder[]>(listKey(base, status));

/** On its list once, newest first as the API sends it. */
const put = (card: PartnerOrder) => (list: PartnerOrder[]) => [...list.filter((o) => o.id !== card.id), card].sort((a, b) => b.id - a.id);
const drop = (id: number) => (list: PartnerOrder[]) => (list.some((o) => o.id === id) ? list.filter((o) => o.id !== id) : list);

/** The counts cannot be changed twice safely, so an answer on its way is read once more instead. */
function count(queries: QueryClient, base: QueryKey, by: Partial<Record<OrderStatus, number>>): void {
  const key = [...base, 'counts'];
  if (queries.isFetching({ queryKey: key, exact: true })) return rereadLive(queries, key);
  changeLive<PartnerOrderCounts>(queries, key, (counts) => {
    const next = { ...counts };
    for (const s of ORDER_STATUSES) next[s] = Math.max(0, (next[s] ?? 0) + (by[s] ?? 0));
    return next;
  });
}

/** order.placed: the event carries the card. */
export function orderPlaced(queries: QueryClient, base: QueryKey, card: PartnerOrder): void {
  changeLive(queries, listKey(base, card.status), put(card));
  count(queries, base, { [card.status]: 1 });
}

/**
 * order.status: the order leaves its list for another. Read again: the order itself where it is open; a
 * list that needs what the event does not carry (a card not on this phone, a new price, an edited
 * order); and everything when an older server does not say where it was.
 */
export function orderMoved(queries: QueryClient, base: QueryKey, { id, status, from }: PartnerOrderStatusEvent): void {
  if (status && !from) return void queries.invalidateQueries({ queryKey: base });
  void queries.invalidateQueries({ queryKey: [...base, 'one', id], exact: true });
  // Its delivery man changed: no list shows him.
  if (!status || !from) return;
  if (status === from) return rereadLive(queries, listKey(base, status));
  const card = ORDER_STATUSES.map((s) => cards(queries, base, s)?.find((o) => o.id === id)).find(Boolean);
  for (const s of ORDER_STATUSES) if (s !== status) changeLive(queries, listKey(base, s), drop(id));
  if (card && status !== 'awaiting_approval') changeLive(queries, listKey(base, status), put({ ...card, status }));
  else rereadLive(queries, listKey(base, status));
  count(queries, base, { [from]: -1, [status]: 1 });
}
