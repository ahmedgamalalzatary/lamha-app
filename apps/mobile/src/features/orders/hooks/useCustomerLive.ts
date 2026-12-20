import { useQueryClient } from '@tanstack/react-query';
import { CHAT_SOCKET_EVENTS, type CustomerOrderDetails, type DriverSpotEvent, ORDER_CHAT_SOCKET_EVENT, ORDER_SOCKET_EVENTS } from '@tawsela/shared';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { apiOrigin } from '@/core/api/client';
import { session, useSession } from '@/core/auth/session';
import { liveSocketOptions, renewAndReconnect } from '@/core/api/live-reconnect';
import { CHAT_KEY } from '@/features/chat/api/chat';
import { orderChatChanged } from '@/features/order-chat/api/order-chat';
import { customerOrderChanged, ordersApi, ordersKey } from '../api/orders';

/**
 * The customer's orders, live (contract §8.8, §12 S3): a change of status or captain refreshes طلباتي
 * and the open order; while one is out for delivery, his spot moves on its map (live tracking, §8.8). The socket sends the
 * current access token on every (re)connect; when the server drops it (an expired token), one API
 * call renews the token and the socket connects again.
 */
export function useCustomerLive(): void {
  const queries = useQueryClient();
  const customerId = useSession((s) => (s.user?.role === 'customer' ? s.user.id : undefined));

  useEffect(() => {
    if (customerId === undefined) return;
    const socket = io(apiOrigin(), {
      transports: ['websocket'],
      ...liveSocketOptions(),
      auth: (cb) => cb({ token: session.accessToken() ?? '' }),
    });
    const refresh = () => void queries.invalidateQueries({ queryKey: ordersKey });
    let cancelRetry: (() => void) | undefined;
    // Anything that changed while it was away.
    socket.on('ready', () => {
      refresh();
      void queries.invalidateQueries({ queryKey: CHAT_KEY });
    });
    socket.on(ORDER_SOCKET_EVENTS.status, ({ id }: { id: number }) => customerOrderChanged(queries, customerId, id));
    // Live tracking (§8.8): the delivery man moved; his marker moves without reading the order again.
    socket.on(ORDER_SOCKET_EVENTS.driverSpot, ({ orderId, lat, lng, at }: DriverSpotEvent) => {
      const key = [...ordersKey, customerId, orderId];
      const order = queries.getQueryData<CustomerOrderDetails>(key);
      if (order?.tracking) queries.setQueryData<CustomerOrderDetails>(key, { ...order, tracking: { ...order.tracking, spot: { lat, lng, at } } });
      else void queries.invalidateQueries({ queryKey: key });
    });
    // L12 #15: the support chat changed (an answer, a close).
    socket.on(CHAT_SOCKET_EVENTS.customer, () => void queries.invalidateQueries({ queryKey: CHAT_KEY }));
    // B3: the driver wrote, or read what the customer wrote.
    socket.on(ORDER_CHAT_SOCKET_EVENT, ({ orderId }: { orderId: number }) => orderChatChanged(queries, orderId));
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        ordersApi.list,
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
    };
  }, [customerId, queries]);
}
