'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { OutreachInput, OutreachPreview, OutreachSent } from '@tawsela/shared';
import { api } from '@/core/api/client';

/** D13: who a send would reach, worked out by the API before sending. */
export const usePreviewOutreach = () => useMutation({ mutationFn: (body: OutreachInput) => api.request<OutreachPreview>('/admin/outreach/preview', { method: 'POST', body }) });

/** Sends it; a coupon's linked customers and last reminder change, so the coupons reload. */
export function useSendOutreach() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: OutreachInput) => api.request<OutreachSent>('/admin/outreach', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'coupons'] }),
  });
}
