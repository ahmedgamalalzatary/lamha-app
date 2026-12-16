'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminSendPrices, DeliverySettings, DeliveryTier, DeliveryTiersSettings, PointsSettings, SendPriceInput } from '@tawsela/shared';
import { api } from '@/core/api/client';

const KEY = ['admin', 'settings', 'delivery'] as const;

export const useDeliverySettings = () => useQuery({ queryKey: KEY, queryFn: () => api.request<DeliverySettings>('/admin/settings/delivery') });

const POINTS_KEY = ['admin', 'settings', 'points'] as const;

export const usePointsSettings = () => useQuery({ queryKey: POINTS_KEY, queryFn: () => api.request<PointsSettings>('/admin/settings/points') });

export function useSavePointsSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: PointsSettings) => api.request<PointsSettings>('/admin/settings/points', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(POINTS_KEY, saved),
  });
}

const SEND_KEY = ['admin', 'send-prices'] as const;

/** الإعدادات › أسعار ابعت أي حاجة (L7 #18). */
export const useSendPrices = () => useQuery({ queryKey: SEND_KEY, queryFn: () => api.request<AdminSendPrices>('/admin/send-prices') });

export function useSaveSendPrice() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: SendPriceInput) => api.request<AdminSendPrices>('/admin/send-prices', { method: 'PUT', body }),
    // The rows keep their own drafts, so only the table's prices change under them.
    onSuccess: (table) => client.setQueryData(SEND_KEY, table),
  });
}

export function useSaveDeliverySettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DeliverySettings) => api.request<DeliverySettings>('/admin/settings/delivery', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(KEY, saved),
  });
}

const TIERS_KEY = ['admin', 'settings', 'delivery-tiers'] as const;

/** C1 جدول مسافات التوصيل: the rows and how many stores use them. */
export const useDeliveryTiers = () => useQuery({ queryKey: TIERS_KEY, queryFn: () => api.request<DeliveryTiersSettings>('/admin/settings/delivery-tiers') });

export function useSaveDeliveryTiers() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (tiers: DeliveryTier[]) => api.request<DeliveryTiersSettings>('/admin/settings/delivery-tiers', { method: 'PUT', body: { tiers } }),
    onSuccess: (saved) => client.setQueryData(TIERS_KEY, saved),
  });
}

/** "تفعيل لكل المتاجر" / "إلغاء التفعيل لكل المتاجر"; the stores' forms read it again. */
export function useTiersForAllStores() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean) => api.request<DeliveryTiersSettings>('/admin/settings/delivery-tiers/stores', { method: 'POST', body: { on } }),
    onSuccess: (saved) => {
      client.setQueryData(TIERS_KEY, saved);
      void client.invalidateQueries({ queryKey: ['admin', 'catalog'] });
    },
  });
}
