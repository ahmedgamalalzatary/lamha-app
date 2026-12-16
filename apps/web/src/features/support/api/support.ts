'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdminRating, AdminTicket, SupportPhone, TicketStatus, TicketType } from '@tawsela/shared';
import { api } from '@/core/api/client';

const TICKETS = ['admin', 'tickets'] as const;
const PHONES = ['admin', 'settings', 'support-phones'] as const;

export const useTickets = (type: TicketType) =>
  useQuery({ queryKey: [...TICKETS, type], queryFn: () => api.request<AdminTicket[]>(`/admin/tickets?type=${type}`) });

/**
 * B2: "استلام" (take), "تم الحل" (close a taken one), "إعادة فتح" (open a closed one again, through the
 * route before B2). The report reads the same tickets, so it refreshes too.
 */
export function useTicketAction() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action }: { id: number; action: 'take' | 'done' | 'reopen' }) =>
      action === 'reopen'
        ? api.request<AdminTicket>(`/admin/tickets/${id}`, { method: 'PATCH', body: { status: 'open' satisfies TicketStatus } })
        : api.request<AdminTicket>(`/admin/tickets/${id}/${action}`, { method: 'POST' }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: TICKETS }), client.invalidateQueries({ queryKey: ['admin', 'reports', 'tickets'] })]),
  });
}

const RATINGS = ['admin', 'ratings'] as const;

/** التقييمات; `reported` keeps only the reviews customers reported (S4). */
export const useRatings = (reported = false) =>
  useQuery({ queryKey: [...RATINGS, reported], queryFn: () => api.request<AdminRating[]>(`/admin/ratings${reported ? '?reported=true' : ''}`) });

/** Hides a review from the store page, or shows it again (S4). */
export function useSetRatingHidden() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, hidden }: { id: number; hidden: boolean }) => api.request<AdminRating>(`/admin/ratings/${id}`, { method: 'PATCH', body: { hidden } }),
    onSuccess: () => client.invalidateQueries({ queryKey: RATINGS }),
  });
}

/** "رد وصّل": the admin's public reply under a review; a new one replaces the old, null removes it. */
export function useSetRatingReply() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reply }: { id: number; reply: string | null }) =>
      api.request<AdminRating>(`/admin/ratings/${id}/reply`, reply === null ? { method: 'DELETE' } : { method: 'PUT', body: { reply } }),
    onSuccess: () => client.invalidateQueries({ queryKey: RATINGS }),
  });
}

export const useSupportPhones = () => useQuery({ queryKey: PHONES, queryFn: () => api.request<SupportPhone[]>('/admin/settings/support-phones') });

export function useSaveSupportPhones() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (phones: SupportPhone[]) => api.request<SupportPhone[]>('/admin/settings/support-phones', { method: 'PUT', body: { phones } }),
    onSuccess: (saved) => client.setQueryData(PHONES, saved),
  });
}
