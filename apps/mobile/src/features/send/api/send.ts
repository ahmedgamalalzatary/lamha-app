import type { PlacedOrder, SendInput, SendOptions } from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';

export const sendApi = {
  options: () => api<SendOptions>('/send/options'),
  place: (body: SendInput) => api<PlacedOrder>('/me/send', { method: 'POST', body }),
};

/** "ابعت أي حاجة"'s zones, prices and whether it is open (L7 #18). */
export const useSendOptions = () => useQuery({ queryKey: ['send', 'options'], queryFn: sendApi.options });
