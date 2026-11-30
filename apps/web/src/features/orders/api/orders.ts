'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminCancelInput, AdminOrder, OrderStatus } from '@tawsela/shared';
import { api } from '@/core/api/client';

/** الطلبات: one status tab, or every order. */
export const useAdminOrders = (status?: OrderStatus) =>
  useQuery({
    queryKey: ['admin', 'orders', status ?? 'all'],
    queryFn: () => api.request<AdminOrder[]>(status ? `/admin/orders?status=${status}` : '/admin/orders'),
    // New orders come in all the time; the table looks again every half minute.
    refetchInterval: 30_000,
  });

/** D1 إلغاء الطلب: who is responsible, a reason and a note. */
export function useCancelOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...body }: AdminCancelInput & { orderId: number }) => api.request<AdminOrder>(`/admin/orders/${orderId}/cancel`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
}
