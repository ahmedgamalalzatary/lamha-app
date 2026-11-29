'use client';

import { useQueryClient } from '@tanstack/react-query';
import { CHAT_SOCKET_EVENTS } from '@tawsela/shared';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { api, apiOrigin } from '@/core/api/client';
import { renewAndReconnect } from '@/core/api/live-reconnect';
import { CHATS } from '../api/chat';

/**
 * المحادثات, live (L12 #15): while the page is open, any thread that changes refreshes the inbox and
 * the open thread. A dropped connection renews the token through a normal call and connects again.
 */
export function useChatLive(): void {
  const queries = useQueryClient();
  useEffect(() => {
    const socket = io(apiOrigin, { transports: ['websocket'], auth: (cb) => cb({ token: api.session()?.accessToken ?? '' }) });
    const refresh = () => void queries.invalidateQueries({ queryKey: CHATS });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', refresh);
    socket.on(CHAT_SOCKET_EVENTS.admin, refresh);
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => api.request('/admin/support/chats'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
    };
  }, [queries]);
}
