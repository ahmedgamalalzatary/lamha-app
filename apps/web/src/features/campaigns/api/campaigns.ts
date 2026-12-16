'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Campaign, CampaignAudience, CampaignInput, CampaignPreview } from '@tawsela/shared';
import { api } from '@/core/api/client';

const KEY = ['admin', 'campaigns'] as const;

export const useCampaigns = () => useQuery({ queryKey: KEY, queryFn: () => api.request<Campaign[]>('/admin/campaigns') });

export function useSendCampaign() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CampaignInput) => api.request<Campaign>('/admin/campaigns', { method: 'POST', body }),
    onSuccess: () => client.invalidateQueries({ queryKey: KEY }),
  });
}

/** D1: "سيصل إلى X عميل": how many the audience reaches now; null asks nothing. */
export const useCampaignPreview = (audience: CampaignAudience | null) =>
  useQuery({
    queryKey: [...KEY, 'preview', audience],
    queryFn: () => api.request<CampaignPreview>('/admin/campaigns/preview', { method: 'POST', body: { audience: audience! } }),
    enabled: audience !== null,
    placeholderData: (previous) => previous,
    retry: false,
  });
