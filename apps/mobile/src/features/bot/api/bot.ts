import { BOT_STREAM_TYPE, type BotProgress } from '@tawsela/shared';
import { useEffect } from 'react';
import { create } from 'zustand';
import { ApiRequestError, apiStream } from '@/core/api/client';
import { useSession } from '@/core/auth/session';
import { useLocale } from '@/core/i18n';
import { useDeliveryScope } from '@/features/addresses/hooks/chosen-address';
import { type BotItem, botHistory, botStreamReader } from '../bot-stream';

interface ChatState {
  userId: number | null;
  items: BotItem[];
  /** The question being answered, by its request number; null when none. */
  asking: number | null;
  progress: BotProgress | null;
}

/**
 * مساعد وصّل's chat (E3, owner 2026-12-15: session only): kept in memory for the signed-in customer while
 * the app is open, so it survives leaving the screen; closing the app or another account starts afresh.
 * The question in flight belongs to the chat too, so a screen opened again waits for it, and an answer to
 * a chat that was cleared or changed hands since is dropped.
 */
const useChatStore = create<ChatState>(() => ({ userId: null, items: [], asking: null, progress: null }));

let requests = 0;
let seq = 0;
const nextId = () => `bot-${Date.now()}-${++seq}`;
/** A new chat: any answer still on its way no longer belongs to it. */
const startAfresh = (userId: number | null) => {
  requests += 1;
  useChatStore.setState({ userId, items: [], asking: null, progress: null });
};

export function useBotChat() {
  const userId = useSession((s) => s.user?.id ?? null);
  const stored = useChatStore();
  const mine = stored.userId === userId;
  const items = mine ? stored.items : [];
  const { addressId, zoneId } = useDeliveryScope();
  const lang = useLocale();

  // Another account: the last one's chat is gone, not just hidden.
  useEffect(() => {
    if (useChatStore.getState().userId !== userId) startAfresh(userId);
  }, [userId]);

  /** Asks one question with the chat so far; the answer, or why it failed, joins the chat. */
  const ask = async (text: string, before: BotItem[] = items) => {
    const question = text.trim();
    if (!question || useChatStore.getState().asking !== null) return;
    const request = ++requests;
    const current = () => useChatStore.getState().asking === request;
    const withQuestion: BotItem[] = [...before, { id: nextId(), kind: 'question', text: question }];
    useChatStore.setState({ userId, items: withQuestion, asking: request, progress: null });
    let reply: BotItem;
    try {
      const reader = botStreamReader((progress) => current() && useChatStore.setState({ progress }));
      const res = await apiStream(
        '/me/bot',
        {
          method: 'POST',
          headers: { Accept: BOT_STREAM_TYPE },
          body: { messages: botHistory(withQuestion), addressId, zoneId: addressId === undefined ? zoneId : undefined, lang },
        },
        (text) => {
          try {
            reader.update(text);
          } catch {
            // An error or broken line: the reader keeps it, and finish() below throws BOT_FAILED.
          }
        },
      );
      reply = { id: nextId(), kind: 'answer', answer: reader.finish(res.status, res.text) };
    } catch (e) {
      const error = e instanceof ApiRequestError ? e : null;
      reply = { id: nextId(), kind: 'failed', code: error?.code ?? (error?.status === 0 ? 'NETWORK' : 'BOT_FAILED'), limit: error?.limit };
    }
    if (current()) useChatStore.setState({ items: [...withQuestion, reply], asking: null, progress: null });
  };

  /** Asks the last question again, after a failure. */
  const retry = () => {
    const at = items.findLastIndex((i) => i.kind === 'question');
    const last = items[at];
    if (last?.kind === 'question') void ask(last.text, items.slice(0, at));
  };

  return {
    items,
    ask: (text: string) => void ask(text),
    retry,
    asking: mine && stored.asking !== null,
    progress: mine ? stored.progress : null,
    clear: () => startAfresh(userId),
  };
}
