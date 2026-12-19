'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminGameSettings, GameSettings } from '@tawsela/shared';
import { api } from '@/core/api/client';

const SETTINGS = ['admin', 'game', 'settings'] as const;

/** الإعدادات › وصّلها: this week's numbers refresh every minute while the page is open. */
export const useGameSettings = () =>
  useQuery({ queryKey: SETTINGS, queryFn: () => api.request<AdminGameSettings>('/admin/game/settings'), refetchInterval: 60_000 });

export function useSaveGameSettings() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<GameSettings>) => api.request<AdminGameSettings>('/admin/game/settings', { method: 'PATCH', body }),
    onSuccess: (saved) => client.setQueryData(SETTINGS, saved),
  });
}
