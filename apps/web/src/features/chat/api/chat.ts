'use client';

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type AdminChat, type AdminChatThread, type AdminFaq, CHAT, type ChatAutoReplies, type ChatAbout, type ChatAboutSent, type ChatMessage, type ChatParty, type ChatStatus, type ChatUnread, type FaqInput } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { uploadImage } from '@/core/api/uploads';

/** The support inbox (L12 #15); the admins' socket refreshes it (useChatLive). */
export const CHATS = ['admin', 'support'] as const;
const FAQS = ['admin', 'faqs'] as const;

/** One side's inbox (B1), 50 at a time, the latest first; waits until the side is known. */
export function useChats(party: ChatParty | null, status: ChatStatus) {
  return useInfiniteQuery({
    queryKey: [...CHATS, 'list', party, status],
    queryFn: ({ pageParam }) => api.request<AdminChat[]>(`/admin/support/chats?party=${party}&status=${status}&offset=${pageParam}`),
    enabled: party !== null,
    initialPageParam: 0,
    // A full page may have more after it; the next starts where the shown rows end.
    getNextPageParam: (last, pages) => (last.length === CHAT.inboxPage ? pages.reduce((n, p) => n + p.length, 0) : undefined),
  });
}

export function useThread(id: number | null) {
  return useInfiniteQuery({
    queryKey: [...CHATS, 'thread', id],
    queryFn: ({ pageParam }) => api.request<AdminChatThread>(`/admin/support/chats/${id}${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: id !== null,
  });
}

/** The threads waiting per side; only the sides this account may read are in it (the tabs). */
export const useChatUnread = () => useQuery({ queryKey: [...CHATS, 'unread'], queryFn: () => api.request<ChatUnread>('/admin/support/chats/unread') });

/** Photos go up first (private, B1), then the answer with their paths. */
export function useReply(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, photos }: { text: string; photos: File[] }) => {
      const paths: string[] = [];
      for (const file of photos) paths.push((await uploadImage(file, '/admin/support/chats/photos')).url);
      return api.request<ChatMessage>(`/admin/support/chats/${id}/messages`, { method: 'POST', body: { text, photos: paths } });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CHATS }),
  });
}

/** Who and which order, before the team writes first about it (from the orders table's headset). */
export const useChatAbout = (about: { user: number; order: number } | null) =>
  useQuery({
    queryKey: [...CHATS, 'about', about?.user, about?.order],
    queryFn: () => api.request<ChatAbout>(`/admin/support/chats/about?user=${about!.user}&order=${about!.order}`),
    enabled: about !== null,
  });

/** A message carrying the order, in the person's thread; the first one makes the thread. */
export function useWriteAbout(about: { user: number; order: number }) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, photos }: { text: string; photos: File[] }) => {
      const paths: string[] = [];
      for (const file of photos) paths.push((await uploadImage(file, '/admin/support/chats/photos')).url);
      return api.request<ChatAboutSent>('/admin/support/chats/about', { method: 'POST', body: { userId: about.user, orderId: about.order, text, photos: paths } });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CHATS }),
  });
}

export const markRead = (id: number) => api.request<void>(`/admin/support/chats/${id}/read`, { method: 'POST' });

export function useChatStatus(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (status: ChatStatus) => api.request<AdminChat>(`/admin/support/chats/${id}`, { method: 'PATCH', body: { status } }),
    onSuccess: () => client.invalidateQueries({ queryKey: CHATS }),
  });
}

const AUTO_REPLIES = ['admin', 'auto-replies'] as const;

/** الإعدادات › الرد التلقائي: both sides' text and switch. */
export const useAutoReplies = () => useQuery({ queryKey: AUTO_REPLIES, queryFn: () => api.request<ChatAutoReplies>('/admin/support/auto-replies') });

export function useSaveAutoReplies() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ChatAutoReplies) => api.request<ChatAutoReplies>('/admin/support/auto-replies', { method: 'PUT', body }),
    onSuccess: (saved) => client.setQueryData(AUTO_REPLIES, saved),
  });
}

export const useFaqs = () => useQuery({ queryKey: FAQS, queryFn: () => api.request<AdminFaq[]>('/admin/faqs') });

function useFaqChange<T>(fn: (input: T) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => client.invalidateQueries({ queryKey: FAQS }) });
}

export const useCreateFaq = () => useFaqChange((input: FaqInput) => api.request<AdminFaq>('/admin/faqs', { method: 'POST', body: input }));
export const useUpdateFaq = () =>
  useFaqChange(({ id, ...patch }: { id: number } & Partial<FaqInput>) => api.request<AdminFaq>(`/admin/faqs/${id}`, { method: 'PATCH', body: patch }));
export const useDeleteFaq = () => useFaqChange((id: number) => api.request<void>(`/admin/faqs/${id}`, { method: 'DELETE' }));
export const useOrderFaqs = () => useFaqChange((ids: number[]) => api.request<AdminFaq[]>('/admin/faqs/order', { method: 'PUT', body: { ids } }));
