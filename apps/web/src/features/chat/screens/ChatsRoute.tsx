'use client';

import { useSearchParams } from 'next/navigation';
import { ChatsPage } from './ChatsPage';

/** /customers/chats?chat=<id>: the admin bell's link opens that chat (A2). */
export function ChatsRoute() {
  const chat = Number(useSearchParams().get('chat'));
  return <ChatsPage initialChat={Number.isInteger(chat) && chat > 0 ? chat : null} />;
}
