'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { OrderStatus, PartnerAction, PartnerStepInput, PartnerOrder, PartnerOrderCounts, PartnerOrderDetails, PartnerStore, PartnerStoreInput } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { pollEvery, readLive } from '@/core/api/live-lists';

/** Every query about the store's orders starts with this key, so one refresh covers them all. */
export const partnerOrdersKey = ['partner', 'orders'] as const;

/** One status tab of the store's orders. Live events change it (orders-live.ts); the slow read is the fallback. */
export const usePartnerOrders = (status: OrderStatus) =>
  useQuery({
    queryKey: [...partnerOrdersKey, 'list', status],
    queryFn: () => readLive([...partnerOrdersKey, 'list', status], () => api.request<PartnerOrder[]>(`/partner/orders?status=${status}`)),
    refetchInterval: pollEvery(60_000),
  });

export const usePartnerOrder = (id: number | undefined) =>
  useQuery({
    queryKey: [...partnerOrdersKey, 'one', id],
    queryFn: () => api.request<PartnerOrderDetails>(`/partner/orders/${id}`),
    enabled: id !== undefined,
  });

export const usePartnerOrderCounts = () =>
  useQuery({
    queryKey: [...partnerOrdersKey, 'counts'],
    queryFn: () => readLive([...partnerOrdersKey, 'counts'], () => api.request<PartnerOrderCounts>('/partner/orders/counts')),
    refetchInterval: pollEvery(60_000),
  });

/** قبول (with the price of a pharmacy request, §8.11), رفض, تم التجهيز, تم الاستلام. Either way the lists are read again. */
/** "رفض" (D1): why, from the store's list; the note when it was "غير ذلك". */
export type PartnerRejectWhy = Pick<PartnerStepInput, 'reason' | 'note'>;

export function usePartnerStep() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, price, why, prescriptionChecked }: { id: number; action: PartnerAction; price?: number; why?: PartnerRejectWhy; prescriptionChecked?: boolean }) => {
      const body = { ...(price === undefined ? {} : { price }), ...(prescriptionChecked ? { prescriptionChecked } : {}), ...(why ?? {}) };
      return api.request<PartnerOrderDetails>(`/partner/orders/${id}/${action}`, { method: 'POST', body: Object.keys(body).length ? body : undefined });
    },
    onSettled: () => queries.invalidateQueries({ queryKey: partnerOrdersKey }),
  });
}

export const usePartnerStore = () => useQuery({ queryKey: ['partner', 'store'], queryFn: () => api.request<PartnerStore>('/partner/store') });

export function useUpdatePartnerStore() {
  const queries = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<PartnerStoreInput>) => api.request<PartnerStore>('/partner/store', { method: 'PATCH', body }),
    onSuccess: (store) => queries.setQueryData(['partner', 'store'], store),
  });
}
