'use client';

import { useQueryClient } from '@tanstack/react-query';
import { ORDER_SOCKET_EVENTS, type PartnerOrder, type PartnerOrderStatusEvent } from '@tawsela/shared';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';
import { api, apiOrigin } from '@/core/api/client';
import { renewAndReconnect } from '@/core/api/live-reconnect';
import { orderMoved, orderPlaced } from '../api/orders-live';
import { partnerOrdersKey } from '../api/partner';

/* The one socket lives in the partner area (PartnerOrderAlerts); a page reads whether it is connected. */
let shared = false;
const watchers = new Set<() => void>();
function setShared(on: boolean): void {
  shared = on;
  watchers.forEach((w) => w());
}
const watch = (w: () => void) => {
  watchers.add(w);
  return () => watchers.delete(w);
};

/** Whether the partner area's live socket is connected now ("متصل"). */
export const usePartnerConnected = () => useSyncExternalStore(watch, () => shared, () => false);

/**
 * The store's live orders (contract §12 S3): while a /partner page is open, a new order or a status
 * change changes the store's order lists at once, with no request (orders-live.ts); each connect reads them. The socket sends the current access token on
 * every (re)connect; when the server drops it (an expired token), one API call renews the token and
 * the socket connects again. Returns whether it is connected now.
 */
export function usePartnerLive(): boolean {
  const queries = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const socket = io(apiOrigin, {
      transports: ['websocket'],
      auth: (cb) => cb({ token: api.session()?.accessToken ?? '' }),
    });
    const refresh = () => void queries.invalidateQueries({ queryKey: partnerOrdersKey });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', () => {
      setConnected(true);
      setShared(true);
      // Anything that came while it was away.
      refresh();
    });
    socket.on(ORDER_SOCKET_EVENTS.placed, (event?: { order?: PartnerOrder }) => (event?.order ? orderPlaced(queries, partnerOrdersKey, event.order) : refresh()));
    socket.on(ORDER_SOCKET_EVENTS.status, (event: PartnerOrderStatusEvent) => orderMoved(queries, partnerOrdersKey, event));
    socket.on('disconnect', (reason) => {
      setConnected(false);
      setShared(false);
      if (reason !== 'io server disconnect') return;
      // Refused: renew the token through a normal call, then try again.
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api.request('/partner/orders/counts'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
      setShared(false);
    };
  }, [queries]);

  return connected;
}
