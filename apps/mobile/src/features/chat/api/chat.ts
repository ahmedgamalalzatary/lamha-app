import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type AdminChat, type AdminChatThread, CHAT, type ChatMessage, type ChatMessageInput, type ChatStatus, type CustomerChat, type Faq, type UploadedImage } from '@tawsela/shared';
import { photoForm } from '@/core/api/photo-form';
import { api } from '@/core/api/client';
import { supportApi } from '@/features/support/api/support';

/** The customer's thread (L12 #15); the live socket refreshes it (useCustomerLive). */
export const CHAT_KEY = ['support', 'chat'] as const;
/** The admin's inbox and threads; the admins' socket refreshes them (useAdminLive). */
export const INBOX_KEY = ['admin', 'support'] as const;

export const chatApi = {
  mine: (before?: number) => api<CustomerChat>(`/me/support/chat${before ? `?before=${before}` : ''}`),
  send: (body: ChatMessageInput) => api<ChatMessage>('/me/support/chat/messages', { method: 'POST', body }),
  read: () => api<void>('/me/support/chat/read', { method: 'POST' }),
  faqs: () => api<Faq[]>('/support/faqs'),
  inbox: (status: ChatStatus, offset = 0) => api<AdminChat[]>(`/admin/support/chats?status=${status}&offset=${offset}`),
  thread: (id: number, before?: number) => api<AdminChatThread>(`/admin/support/chats/${id}${before ? `?before=${before}` : ''}`),
  reply: (id: number, text: string, photos: string[] = []) => api<ChatMessage>(`/admin/support/chats/${id}/messages`, { method: 'POST', body: { text, photos } }),
  /** A photo for an answer (B1), kept private like the customer's; its path goes in the answer's photos. */
  adminUpload: (base64: string) => api<UploadedImage>('/admin/support/chats/photos', { method: 'POST', body: photoForm(base64, 'answer.jpg') }),
  adminRead: (id: number) => api<void>(`/admin/support/chats/${id}/read`, { method: 'POST' }),
  setStatus: (id: number, status: ChatStatus) => api<AdminChat>(`/admin/support/chats/${id}`, { method: 'PATCH', body: { status } }),
};

/** The thread, newest page first; older pages load as the customer scrolls up. */
export function useMyChat(enabled = true) {
  return useInfiniteQuery({
    queryKey: CHAT_KEY,
    queryFn: ({ pageParam }) => chatApi.mine(pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled,
  });
}

/** Photos go up first (as a complaint's do), then the message with their paths. */
export function useSendChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, photos, orderId }: { text: string; photos: string[]; orderId?: number }) => {
      const urls: string[] = [];
      for (const base64 of photos) urls.push((await supportApi.upload(base64)).url);
      return chatApi.send({ text, photos: urls, ...(orderId === undefined ? {} : { orderId }) });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: CHAT_KEY }),
  });
}

export const useFaqs = () => useQuery({ queryKey: ['support', 'faqs'], queryFn: chatApi.faqs });

/** The inbox, 50 at a time, the latest first; more load as the admin scrolls. */
export function useInbox(status: ChatStatus) {
  return useInfiniteQuery({
    queryKey: [...INBOX_KEY, 'list', status],
    queryFn: ({ pageParam }) => chatApi.inbox(status, pageParam),
    initialPageParam: 0,
    // A full page may have more after it; the next starts where the shown rows end.
    getNextPageParam: (last, pages) => (last.length === CHAT.inboxPage ? pages.reduce((n, p) => n + p.length, 0) : undefined),
  });
}

export function useAdminThread(id: number) {
  return useInfiniteQuery({
    queryKey: [...INBOX_KEY, 'thread', id],
    queryFn: ({ pageParam }) => chatApi.thread(id, pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: Number.isInteger(id),
  });
}

/** Photos go up first, then the answer with their paths (owner, 2026-12-20: the admin app sends photos too). */
export function useReply(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, photos }: { text: string; photos: string[] }) => {
      const urls: string[] = [];
      for (const base64 of photos) urls.push((await chatApi.adminUpload(base64)).url);
      return chatApi.reply(id, text, urls);
    },
    onSuccess: () => client.invalidateQueries({ queryKey: INBOX_KEY }),
  });
}

export function useChatStatus(id: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (status: ChatStatus) => chatApi.setStatus(id, status),
    onSuccess: () => client.invalidateQueries({ queryKey: INBOX_KEY }),
  });
}
