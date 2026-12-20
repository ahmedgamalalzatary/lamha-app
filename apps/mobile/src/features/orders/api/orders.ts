import { type CustomerCancelInput, type CustomerOrderDetails, type MyOrder, newerSpot, type ReorderResult } from '@tawsela/shared';
import { type QueryClient, replaceEqualDeep, useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useSession } from '@/core/auth/session';

/** Every customer order query starts with this: ['orders', userId] is طلباتي, ['orders', userId, id] one order. */
export const ordersKey = ['orders'] as const;

/**
 * One order's status or captain changed (live): طلباتي and that order are read again, not the
 * customer's other open orders (capacity review #6). A reconnect still refreshes them all.
 */
export function customerOrderChanged(client: QueryClient, userId: number, id: number): void {
  void client.invalidateQueries({ queryKey: [...ordersKey, userId], exact: true });
  void client.invalidateQueries({ queryKey: [...ordersKey, userId, id], exact: true });
}

export const ordersApi = {
  list: () => api<MyOrder[]>('/me/orders'),
  details: (id: number) => api<CustomerOrderDetails>(`/me/orders/${id}`),
  reorder: (id: number) => api<ReorderResult>(`/me/orders/${id}/reorder`, { method: 'POST' }),
  /** "موافق" / "مش موافق" on a priced pharmacy request (L7 #19). */
  approve: (id: number) => api<CustomerOrderDetails>(`/me/orders/${id}/approve`, { method: 'POST' }),
  decline: (id: number) => api<CustomerOrderDetails>(`/me/orders/${id}/decline`, { method: 'POST' }),
  /** "إلغاء الطلب" while قيد المراجعة (D1). */
  cancel: (id: number, body: CustomerCancelInput) => api<CustomerOrderDetails>(`/me/orders/${id}/cancel`, { method: 'POST', body }),
};

/** "تفاصيل الطلب" (§8.8). */
export function useMyOrder(id: number) {
  const userId = useSession((s) => (s.user?.role === 'customer' ? s.user.id : undefined));
  return useQuery({
    queryKey: [...ordersKey, userId, id],
    queryFn: () => ordersApi.details(id),
    enabled: userId !== undefined && Number.isInteger(id),
    structuralSharing: keepNewerSpot,
  });
}

/** Live tracking (§8.8): a read that left before a live spot arrived never moves him back on the map. */
function keepNewerSpot(old: unknown, next: unknown): unknown {
  const was = old as CustomerOrderDetails | undefined;
  const now = next as CustomerOrderDetails | undefined;
  const merged = was?.tracking && now?.tracking ? { ...now, tracking: { ...now.tracking, spot: newerSpot(was.tracking.spot, now.tracking.spot) } } : next;
  return replaceEqualDeep(old, merged);
}
