'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminCancelInput, AdminOrder, AdminOrderChat, AssignableDriver, OrderStatus, OrderStatusInput } from '@tawsela/shared';
import { api } from '@/core/api/client';

/** الطلبات: one status tab, or every order; D14: one customer's only; A2: one order (the bell's link). */
export const useAdminOrders = (status?: OrderStatus, customerId?: number, orderId?: number) =>
  useQuery({
    queryKey: ['admin', 'orders', status ?? 'all', customerId ?? 'everyone', orderId ?? 'any'],
    queryFn: () => {
      const q = new URLSearchParams();
      if (status) q.set('status', status);
      if (customerId !== undefined) q.set('customerId', String(customerId));
      if (orderId !== undefined) q.set('id', String(orderId));
      return api.request<AdminOrder[]>(q.size ? `/admin/orders?${q}` : '/admin/orders');
    },
    // New orders come in all the time; the table looks again every half minute.
    refetchInterval: 30_000,
  });

/** B3: an order's driver–customer chat, read-only (orders.chat.read); looks again while open. */
export const useOrderChat = (orderId: number) =>
  useQuery({
    queryKey: ['admin', 'orders', orderId, 'chat'],
    queryFn: () => api.request<AdminOrderChat>(`/admin/orders/${orderId}/chat`),
    refetchInterval: 15_000,
  });

/** C2 تعيين مندوب: the captains on shift, nearest to the store first. */
export const useAssignableDrivers = (orderId: number) =>
  useQuery({ queryKey: ['admin', 'orders', orderId, 'drivers'], queryFn: () => api.request<AssignableDriver[]>(`/admin/orders/${orderId}/drivers`) });

/** C2 تغيير الحالة: any status with its effects; a refusal says why (ORDER_CONTROL_REFUSALS). */
export function useOrderStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...body }: OrderStatusInput & { orderId: number }) => api.request<AdminOrder>(`/admin/orders/${orderId}/status`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
}

/** D1 إلغاء الطلب: who is responsible, a reason and a note. */
export function useCancelOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, ...body }: AdminCancelInput & { orderId: number }) => api.request<AdminOrder>(`/admin/orders/${orderId}/cancel`, { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
}
