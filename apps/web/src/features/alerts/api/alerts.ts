'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminAlertPage, AlertSettings } from '@tawsela/shared';
import { api } from '@/core/api/client';

export const ALERTS = ['admin', 'alerts'] as const;
const SETTINGS = ['admin', 'alerts', 'settings'] as const;

/** The bell (A2): the newest 50, more on demand; the live socket refreshes it. */
export const useAlerts = (enabled: boolean) =>
  useInfiniteQuery({
    queryKey: [...ALERTS, 'page'],
    enabled,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => api.request<AdminAlertPage>(pageParam ? `/admin/alerts?before=${pageParam}` : '/admin/alerts'),
    getNextPageParam: (last) => last.next,
    // Missed pushes (a sleeping laptop) are caught up every minute.
    refetchInterval: 60_000,
  });

export function useReadAlert() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.request<void>(`/admin/alerts/${id}/read`, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ALERTS }),
  });
}

export function useReadAllAlerts() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.request<void>('/admin/alerts/read-all', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: ALERTS }),
  });
}

/** الإعدادات › التنبيهات. */
export const useAlertSettings = () => useQuery({ queryKey: SETTINGS, queryFn: () => api.request<AlertSettings>('/admin/alerts/settings') });

export function useSaveAlertSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: AlertSettings) => api.request<AlertSettings>('/admin/alerts/settings', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(SETTINGS, saved),
  });
}
