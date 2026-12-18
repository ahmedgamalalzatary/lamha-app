import { useQueryClient } from '@tanstack/react-query';
import { CHAT_SOCKET_EVENTS, ORDER_SOCKET_EVENTS, type PartnerOrder, type PartnerOrderStatusEvent } from '@tawsela/shared';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { create } from 'zustand';
import { api, apiOrigin } from '@/core/api/client';
import { session, useSession } from '@/core/auth/session';
import { liveSocketOptions, renewAndReconnect } from '@/core/api/live-reconnect';
import { currentLocale } from '@/core/i18n/locale';
import { CHAT_KEY } from '@/features/chat/api/chat';
import { orderMoved, orderPlaced } from '../api/orders-live';
import { partnerOrdersKey } from '../api/partner';
import { ringNewOrder } from '../ring';

/** Whether the store's live connection is up (shown on الرئيسية). */
export const useLiveConnected = create<boolean>(() => false);

/**
 * The store's live orders (contract §12 S3), while a partner is signed in: a new order rings the
 * phone (buzz, tone and a notification) and goes on its list (the popup shows from it); a status change
 * moves the order's card, with no request for the lists (orders-live.ts). Each connect reads them all,
 * and an answer in the store's support chat reads the chat. The socket sends the current access token on every (re)connect; when the server drops it (an expired token), one API call renews
 * the token and the socket connects again.
 */
export function usePartnerLive(): void {
  const queries = useQueryClient();
  const partnerId = useSession((s) => (s.user?.role === 'partner' ? s.user.id : undefined));

  useEffect(() => {
    if (partnerId === undefined) return;
    const socket = io(apiOrigin(), {
      transports: ['websocket'],
      ...liveSocketOptions(),
      auth: (cb) => cb({ token: session.accessToken() ?? '' }),
    });
    const base = [...partnerOrdersKey, partnerId];
    const refresh = () => void queries.invalidateQueries({ queryKey: partnerOrdersKey });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', () => {
      useLiveConnected.setState(true, true);
      // Anything that came while it was away.
      refresh();
    });
    socket.on(ORDER_SOCKET_EVENTS.placed, (payload: { order?: PartnerOrder }) => {
      if (!payload?.order) return refresh();
      void ringNewOrder(payload.order, currentLocale(), useSession.getState().user?.notificationSound ?? true);
      orderPlaced(queries, base, payload.order);
    });
    socket.on(ORDER_SOCKET_EVENTS.status, (event: PartnerOrderStatusEvent) => orderMoved(queries, base, event));
    socket.on(CHAT_SOCKET_EVENTS.customer, () => void queries.invalidateQueries({ queryKey: CHAT_KEY }));
    socket.on('disconnect', (reason) => {
      useLiveConnected.setState(false, true);
      if (reason !== 'io server disconnect') return;
      // Refused: renew the token through a normal call, then try again.
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api('/partner/orders/counts'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
      useLiveConnected.setState(false, true);
    };
  }, [partnerId, queries]);
}
