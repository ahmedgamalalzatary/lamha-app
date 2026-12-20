'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminPopup, PopupInput } from '@tawsela/shared';
import { api } from '@/core/api/client';

const POPUPS = ['admin', 'popups'] as const;

/** الإعلانات المنبثقة [Owner, 2026-12-20], newest first. */
export const usePopups = () => useQuery({ queryKey: POPUPS, queryFn: () => api.request<AdminPopup[]>('/admin/popups') });

export function useSavePopup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<PopupInput> & { id?: number }) =>
      id === undefined ? api.request<AdminPopup>('/admin/popups', { method: 'POST', body }) : api.request<AdminPopup>(`/admin/popups/${id}`, { method: 'PATCH', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: POPUPS }),
  });
}

export function useDeletePopup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => api.request<void>(`/admin/popups/${id}`, { method: 'DELETE' }),
    onSuccess: () => client.invalidateQueries({ queryKey: POPUPS }),
  });
}
