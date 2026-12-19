'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminBotSettings, BotSettings } from '@tawsela/shared';
import { api } from '@/core/api/client';

const SETTINGS = ['admin', 'bot', 'settings'] as const;

/** الإعدادات › مساعد وصّل (E2): today's numbers refresh every minute while the page is open. */
export const useBotSettings = () =>
  useQuery({ queryKey: SETTINGS, queryFn: () => api.request<AdminBotSettings>('/admin/bot/settings'), refetchInterval: 60_000 });

export function useSaveBotSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<BotSettings>) => api.request<AdminBotSettings>('/admin/bot/settings', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(SETTINGS, saved),
  });
}
