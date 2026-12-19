import { BOT_STREAM_TYPE, type BotProgress } from '@tawsela/shared';
import { useState } from 'react';
import { create } from 'zustand';
import { ApiRequestError, apiResponse } from '@/core/api/client';
import { useSession } from '@/core/auth/session';
import { useLocale } from '@/core/i18n';
import { useDeliveryScope } from '@/features/addresses/hooks/chosen-address';
import { type BotItem, botHistory, readBotStream } from '../bot-stream';

/**
 * مساعد وصّل's chat (E3, owner 2026-12-15: session only): kept in memory for the signed-in customer while
 * the app is open, so it survives leaving the screen; closing the app or another account starts afresh.
 */
const useChatStore = create<{ userId: number | null; items: BotItem[] }>(() => ({ userId: null, items: [] }));

let seq = 0;
const nextId = () => `bot-${Date.now()}-${++seq}`;

export function useBotChat() {
  const userId = useSession((s) => s.user?.id ?? null);
  const stored = useChatStore();
  const items = stored.userId === userId ? stored.items : [];
  const { addressId, zoneId } = useDeliveryScope();
  const lang = useLocale();
  const [progress, setProgress] = useState<BotProgress | null>(null);
  const [asking, setAsking] = useState(false);

  const set = (next: BotItem[]) => useChatStore.setState({ userId, items: next });

  /** Asks one question with the chat so far; the answer, or why it failed, joins the chat. */
  const ask = async (text: string, before: BotItem[] = items) => {
    const question = text.trim();
    if (!question || asking) return;
    const withQuestion: BotItem[] = [...before, { id: nextId(), kind: 'question', text: question }];
    set(withQuestion);
    setAsking(true);
    setProgress(null);
    try {
      const res = await apiResponse('/me/bot', {
        method: 'POST',
        headers: { Accept: BOT_STREAM_TYPE },
        body: { messages: botHistory(withQuestion), addressId, zoneId: addressId === undefined ? zoneId : undefined, lang },
      });
      const answer = await readBotStream(res, setProgress);
      set([...withQuestion, { id: nextId(), kind: 'answer', answer }]);
    } catch (e) {
      const error = e instanceof ApiRequestError ? e : null;
      set([...withQuestion, { id: nextId(), kind: 'failed', code: error?.code ?? (error?.status === 0 ? 'NETWORK' : 'BOT_FAILED'), limit: error?.limit }]);
    } finally {
      setAsking(false);
      setProgress(null);
    }
  };

  /** Asks the last question again, after a failure. */
  const retry = () => {
    const at = items.findLastIndex((i) => i.kind === 'question');
    const last = items[at];
    if (last?.kind === 'question') void ask(last.text, items.slice(0, at));
  };

  return { items, ask: (text: string) => void ask(text), retry, asking, progress, clear: () => set([]) };
}
