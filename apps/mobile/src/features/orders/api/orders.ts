import type { CustomerCancelInput, CustomerOrderDetails, MyOrder, ReorderResult } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useSession } from '@/core/auth/session';

/** Every customer order query starts with this, so one live status change refreshes them all. */
export const ordersKey = ['orders'] as const;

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
  });
}
