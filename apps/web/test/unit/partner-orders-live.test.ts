import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { ORDER_STATUSES, type OrderStatus, type PartnerOrder, type PartnerOrderCounts } from '@tawsela/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { orderMoved, orderPlaced } from '@/features/partner/api/orders-live';

const BASE = ['partner', 'orders'];
const list = (s: OrderStatus) => [...BASE, 'list', s];
const card = (id: number, status: OrderStatus = 'pending_review') => ({ id, status }) as PartnerOrder;
let queries: QueryClient;
/** What was asked of the API. */
let asked: string[];
let stops: (() => void)[];

function show(key: readonly unknown[], data: unknown) {
  queries.setQueryData(key, data, { updatedAt: Date.now() - 10_000 });
  const observer = new QueryObserver(queries, { queryKey: key, queryFn: async () => (asked.push(key.slice(BASE.length).join(' ')), data), staleTime: Infinity });
  stops.push(observer.subscribe(() => undefined));
}
const ids = (s: OrderStatus) => queries.getQueryData<PartnerOrder[]>(list(s))!.map((o) => o.id);
const counts = () => queries.getQueryData<PartnerOrderCounts>([...BASE, 'counts'])!;

beforeEach(() => {
  queries = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  asked = [];
  stops = [];
  show([...BASE, 'counts'], { ...Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0])), pending_review: 2, preparing: 1 });
  show(list('pending_review'), [card(5), card(3)]);
  show(list('preparing'), [card(2, 'preparing')]);
});
afterEach(() => stops.forEach((stop) => stop()));

describe('the store\'s lists, live, without reading them again (load test 11)', () => {
  it('a new order goes on top of الطلبات الجديده and is counted', () => {
    orderPlaced(queries, BASE, card(6));
    expect(ids('pending_review')).toEqual([6, 5, 3]);
    expect(counts()).toMatchObject({ pending_review: 3, preparing: 1 });
    expect(asked).toEqual([]);
  });

  it('an accepted order moves to its new tab, newest first, and the counts follow', () => {
    orderMoved(queries, BASE, { id: 3, from: 'pending_review', status: 'preparing' });
    expect(ids('pending_review')).toEqual([5]);
    expect(queries.getQueryData<PartnerOrder[]>(list('preparing'))).toEqual([card(3, 'preparing'), card(2, 'preparing')]);
    expect(counts()).toMatchObject({ pending_review: 1, preparing: 2 });
    expect(asked).toEqual([]);
  });

  it('an old card left on a tab no longer open is not shown again: the new tab is read', () => {
    // Opened earlier, then left: the admin's edit only marked it old.
    queries.setQueryData(list('ready'), [{ ...card(7, 'ready'), total: 100 }]);
    orderMoved(queries, BASE, { id: 7, from: 'ready', status: 'ready' });
    show(list('out_for_delivery'), []);
    orderMoved(queries, BASE, { id: 7, from: 'ready', status: 'out_for_delivery' });
    expect(ids('out_for_delivery')).toEqual([]);
    expect(asked).toEqual(['list out_for_delivery']);
  });

  it('the card comes from the list the order was on, not from an older one', () => {
    queries.setQueryData(list('awaiting_approval'), [{ ...card(2, 'awaiting_approval'), total: 100 }]);
    queries.setQueryData(list('preparing'), [{ ...card(2, 'preparing'), total: 150 }], { updatedAt: Date.now() - 10_000 });
    show(list('ready'), []);
    orderMoved(queries, BASE, { id: 2, from: 'preparing', status: 'ready' });
    expect(queries.getQueryData<PartnerOrder[]>(list('ready'))).toEqual([{ ...card(2, 'ready'), total: 150 }]);
  });

  it('counts read a moment ago may have the event already: they are read again, not counted twice', () => {
    queries.setQueryData([...BASE, 'counts'], { ...counts(), pending_review: 3 });
    orderPlaced(queries, BASE, card(6));
    expect(counts().pending_review).toBe(3);
    expect(asked).toEqual(['counts']);
  });

  it('only the order on screen is read when its captain changes', () => {
    show([...BASE, 'one', 2], card(2, 'preparing'));
    orderMoved(queries, BASE, { id: 2 });
    expect(asked).toEqual(['one 2']);
  });

  it('a card it does not have, a new price or an edited order: that one list is read', () => {
    orderMoved(queries, BASE, { id: 99, from: 'ready', status: 'preparing' });
    expect(asked).toEqual(['list preparing']);
    asked = [];
    show(list('awaiting_approval'), []);
    orderMoved(queries, BASE, { id: 5, from: 'pending_review', status: 'awaiting_approval' });
    expect(ids('pending_review')).toEqual([3]);
    expect(asked).toEqual(['list awaiting_approval']);
    asked = [];
    orderMoved(queries, BASE, { id: 3, from: 'pending_review', status: 'pending_review' });
    expect(asked).toEqual(['list pending_review']);
  });

  it('an older server does not say where the order was: everything is read', () => {
    orderMoved(queries, BASE, { id: 3, status: 'preparing' });
    expect(asked.sort()).toEqual(['counts', 'list pending_review', 'list preparing']);
  });
});
