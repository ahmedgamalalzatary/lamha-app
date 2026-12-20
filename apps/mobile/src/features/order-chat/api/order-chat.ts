import { type QueryClient, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import type { OrderChat, OrderChatMessage, OrderChatQuick, OrderChatSender } from '@tawsela/shared';
import { api } from '@/core/api/client';
import { driverKey } from '@/features/driver/api/driver';
import { ordersKey } from '@/features/orders/api/orders';
import { supportApi } from '@/features/support/api/support';

/** محادثة المندوب والعميل (B3): each order's thread; the live socket refreshes it (order:chat). */
export const ORDER_CHAT_KEY = ['order-chat'] as const;

/** The customer's side is under me/orders, the driver's under driver/orders. */
const base = (side: OrderChatSender, orderId: number) => (side === 'driver' ? `/driver/orders/${orderId}/chat` : `/me/orders/${orderId}/chat`);

export const orderChatApi = {
  thread: (side: OrderChatSender, orderId: number, before?: number) => api<OrderChat>(`${base(side, orderId)}${before ? `?before=${before}` : ''}`),
  send: (side: OrderChatSender, orderId: number, body: { text: string; photos: string[]; quick?: OrderChatQuick }) =>
    api<OrderChatMessage>(base(side, orderId), { method: 'POST', body }),
  read: (side: OrderChatSender, orderId: number) => api<void>(`${base(side, orderId)}/read`, { method: 'POST' }),
};

/** The thread, newest page first; older pages load while scrolling up. */
export function useOrderChat(side: OrderChatSender, orderId: number) {
  return useInfiniteQuery({
    queryKey: [...ORDER_CHAT_KEY, orderId],
    queryFn: ({ pageParam }) => orderChatApi.thread(side, orderId, pageParam || undefined),
    initialPageParam: 0,
    getNextPageParam: (last) => last.next ?? undefined,
    enabled: Number.isInteger(orderId),
  });
}

/** Photos go up first (POST /v1/me/uploads, either side), then the message with their paths. */
export function useSendOrderChat(side: OrderChatSender, orderId: number) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ text, photos, quick }: { text: string; photos: string[]; quick?: OrderChatQuick }) => {
      const urls: string[] = [];
      for (const base64 of photos) urls.push((await supportApi.upload(base64)).url);
      return orderChatApi.send(side, orderId, { text, photos: urls, ...(quick ? { quick } : {}) });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: [...ORDER_CHAT_KEY, orderId] }),
  });
}

/** A message came or was read (live order:chat): the thread and the unread count on the order's page. */
export function orderChatChanged(client: QueryClient, orderId: number): void {
  void client.invalidateQueries({ queryKey: [...ORDER_CHAT_KEY, orderId] });
  void client.invalidateQueries({ queryKey: ordersKey });
  void client.invalidateQueries({ queryKey: driverKey });
}
