import { useQueryClient } from '@tanstack/react-query';
import { CHAT_SOCKET_EVENTS } from '@tawsela/shared';
import { useEffect } from 'react';
import { io } from 'socket.io-client';
import { apiOrigin } from '@/core/api/client';
import { liveSocketOptions, renewAndReconnect } from '@/core/api/live-reconnect';
import { session, useSession } from '@/core/auth/session';
import { chatApi, INBOX_KEY } from '../api/chat';

/**
 * The admin app's support inbox, live (L12 #15): any thread that changes refreshes الدعم and the open
 * thread. Like the other roles' sockets, a dropped connection renews the token and connects again.
 */
export function useAdminLive(): void {
  const queries = useQueryClient();
  const adminId = useSession((s) => (s.user?.role === 'admin' ? s.user.id : undefined));

  useEffect(() => {
    if (adminId === undefined) return;
    const socket = io(apiOrigin(), { transports: ['websocket'], ...liveSocketOptions(), auth: (cb) => cb({ token: session.accessToken() ?? '' }) });
    const refresh = () => void queries.invalidateQueries({ queryKey: INBOX_KEY });
    let cancelRetry: (() => void) | undefined;
    socket.on('ready', refresh);
    socket.on(CHAT_SOCKET_EVENTS.admin, refresh);
    socket.on('disconnect', (reason) => {
      if (reason !== 'io server disconnect') return;
      cancelRetry?.();
      cancelRetry = renewAndReconnect(
        () => socket.connect(),
        () => chatApi.inbox('open'),
      );
    });
    return () => {
      cancelRetry?.();
      socket.disconnect();
    };
  }, [adminId, queries]);
}

export function AdminLive() {
  useAdminLive();
  return null;
}
