'use client';

import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ADMIN_ORDERS_PAGE,
  type AdminCancelInput,
  type AdminOrder,
  type AdminOrderChat,
  type AdminOrderCounts,
  type AdminOrderReceipt,
  type AssignableDriver,
  type OrderEditForm,
  type OrderEditInput,
  type OrderEditResult,
  type OrderStatus,
  type OrderStatusInput,
} from '@tawsela/shared';
import { api } from '@/core/api/client';

/** What الطلبات shows (owner, 2026-12-20): any of the statuses (none = all), a search, one customer (D14), one order (A2). */
export interface OrdersFind {
  status: OrderStatus[];
  q: string;
  customerId?: number;
  orderId?: number;
}

const findParams = (find: { status?: OrderStatus[]; q: string; customerId?: number; orderId?: number }) => {
  const q = new URLSearchParams();
  if (find.status?.length) q.set('status', find.status.join(','));
  if (find.q) q.set('q', find.q);
  if (find.customerId !== undefined) q.set('customerId', String(find.customerId));
  if (find.orderId !== undefined) q.set('id', String(find.orderId));
  return q;
};

/** One table, 50 a page, newest first; the shown rows stay while a new search loads. */
export const useAdminOrders = (find: OrdersFind) =>
  useInfiniteQuery({
    queryKey: ['admin', 'orders', 'list', find.status.join(','), find.q, find.customerId ?? 'everyone', find.orderId ?? 'any'],
    queryFn: ({ pageParam }) => {
      const q = findParams(find);
      if (pageParam) q.set('before', String(pageParam));
      return api.request<AdminOrder[]>(q.size ? `/admin/orders?${q}` : '/admin/orders');
    },
    initialPageParam: 0,
    getNextPageParam: (last) => (last.length === ADMIN_ORDERS_PAGE ? last[last.length - 1]!.id : undefined),
    placeholderData: keepPreviousData,
    // New orders come in all the time; the table looks again every half minute.
    refetchInterval: 30_000,
  });

/** The status filter's numbers: each status's orders for the search shown. */
export const useAdminOrderCounts = (q: string, customerId?: number) =>
  useQuery({
    queryKey: ['admin', 'orders', 'counts', q, customerId ?? 'everyone'],
    queryFn: () => {
      const params = findParams({ q, customerId });
      return api.request<AdminOrderCounts>(params.size ? `/admin/orders/counts?${params}` : '/admin/orders/counts');
    },
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

/** الفاتورة: the order and its items; asked again each time it opens, as an edit may have changed them. */
export const useOrderReceipt = (orderId: number) =>
  useQuery({ queryKey: ['admin', 'orders', orderId, 'receipt'], queryFn: () => api.request<AdminOrderReceipt>(`/admin/orders/${orderId}/receipt`), staleTime: 0, gcTime: 0 });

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

/** C2 تعديل الطلب: what the form starts from. */
export const useOrderEditForm = (orderId: number) =>
  useQuery({ queryKey: ['admin', 'orders', orderId, 'edit'], queryFn: () => api.request<OrderEditForm>(`/admin/orders/${orderId}/edit`), staleTime: 0 });

/** C2: the edit worked out by the server and rolled back, for the live total; null input asks nothing. */
export const useOrderEditPreview = (orderId: number, input: OrderEditInput | null) =>
  useQuery({
    queryKey: ['admin', 'orders', orderId, 'preview', input],
    queryFn: () => api.request<OrderEditResult>(`/admin/orders/${orderId}/preview`, { method: 'POST', body: input! }),
    enabled: input !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });

/** C2: saves the edit; every money figure follows, the excess paid goes back. */
export function useEditOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ orderId, input }: { orderId: number; input: OrderEditInput }) => api.request<OrderEditResult>(`/admin/orders/${orderId}`, { method: 'PATCH', body: input }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
}
