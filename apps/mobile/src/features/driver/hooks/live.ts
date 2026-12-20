import { useQueryClient } from '@tanstack/react-query';
import { CHAT_SOCKET_EVENTS, DRIVER_SOCKET_EVENTS, type DriverOfferEvent, ORDER_CHAT_SOCKET_EVENT } from '@tawsela/shared';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { create } from 'zustand';
import { api, apiOrigin } from '@/core/api/client';
import { session, useSession } from '@/core/auth/session';
import { liveSocketOptions, renewAndReconnect } from '@/core/api/live-reconnect';
import { CHAT_KEY } from '@/features/chat/api/chat';
import { orderChatChanged } from '@/features/order-chat/api/order-chat';
import { driverKey } from '../api/driver';
import { offerArrived, offerGone } from '../api/offers-live';

/** Whether the delivery man's live connection is up. */
export const useDriverConnected = create<boolean>(() => false);

/**
 * The delivery man's live offers (contract §10, §12 S3), while one is signed in: a new offer and an
 * offer gone change the list on the phone with no request; a change to one of his own orders (and each
 * connect) reads everything again. The screens ring from the lists. The socket sends the current access
 * token on every (re)connect; when the server drops it (an expired token), one API call renews the token
 * and the socket connects again.
 */
export function useDriverLive(): void {
  const queries = useQueryClient();
  const driverId = useSession((s) => (s.user?.role === 'driver' ? s.user.id : undefined));

  useEffect(() => {
    if (driverId === undefined) return;
    const socket = io(apiOrigin(), {
      transports: ['websocket'],
      ...liveSocketOptions(),
      auth: (cb) => cb({ token: session.accessToken() ?? '' }),
    });
    const refresh = () => void queries.invalidateQueries({ queryKey: driverKey });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', () => {
      useDriverConnected.setState(true, true);
      refresh();
    });
    socket.on(DRIVER_SOCKET_EVENTS.offer, (event: DriverOfferEvent) => void offerArrived(queries, driverId, event));
    socket.on(DRIVER_SOCKET_EVENTS.offerGone, ({ id }: { id: number }) => offerGone(queries, driverId, id));
    socket.on(DRIVER_SOCKET_EVENTS.order, refresh);
    // B1: the team answered his support chat.
    socket.on(CHAT_SOCKET_EVENTS.customer, () => void queries.invalidateQueries({ queryKey: CHAT_KEY }));
    // B3: the customer wrote, or read what he wrote.
    socket.on(ORDER_CHAT_SOCKET_EVENT, ({ orderId }: { orderId: number }) => orderChatChanged(queries, orderId));
    socket.on('disconnect', (reason) => {
      useDriverConnected.setState(false, true);
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api('/driver/shift'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
      useDriverConnected.setState(false, true);
    };
  }, [driverId, queries]);
}
