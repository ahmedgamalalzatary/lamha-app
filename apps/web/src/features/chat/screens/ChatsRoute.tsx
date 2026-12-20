'use client';

import { useSearchParams } from 'next/navigation';
import { ChatsPage } from './ChatsPage';

const idOf = (value: string | null) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * /customers/chats?chat=<id>: the admin bell's link opens that chat (A2). ?to=<account>&order=<id>: the
 * orders table's headset, a chat with that person about that order.
 */
export function ChatsRoute() {
  const params = useSearchParams();
  const to = idOf(params.get('to'));
  const order = idOf(params.get('order'));
  return <ChatsPage initialChat={idOf(params.get('chat'))} about={to !== null && order !== null ? { user: to, order } : null} />;
}
