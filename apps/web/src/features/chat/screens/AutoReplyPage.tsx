'use client';

import { CHAT, CHAT_PARTIES, type ChatAutoReplies, chatAutoReplyProblem, type ChatParty } from '@tawsela/shared';
import { useId, useRef, useState } from 'react';
import { Button, ErrorLine, LoadState, Switch } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useCan } from '@/features/auth/permissions';
import { useAutoReplies, useSaveAutoReplies } from '../api/chat';

const SIDES: Record<ChatParty, { title: string; hint: string }> = {
  customer: { title: 'محادثات العملاء والمتاجر', hint: 'تصل للعميل أو المتجر مع أول رسالة في كل محادثة جديدة.' },
  driver: { title: 'محادثات المناديب', hint: 'تصل للمندوب مع أول رسالة في كل محادثة جديدة.' },
};

/**
 * الإعدادات › الرد التلقائي (owner 2026-12-22) [Open: name and layout ours]: per side, the text that answers
 * the first message of each new conversation (the first ever, or the first after the chat was closed), once.
 */
export function AutoReplyPage() {
  const replies = useAutoReplies();
  if (replies.isPending || replies.isError) {
    return <LoadState error={replies.isError ? errorMessage(replies.error) : undefined} onRetry={() => void replies.refetch()} />;
  }
  return <AutoReplyForm initial={replies.data} />;
}

function AutoReplyForm({ initial }: { initial: ChatAutoReplies }) {
  const can = useCan();
  const editable = can('chat_auto_reply.update');
  const save = useSaveAutoReplies();
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const set = (party: ChatParty, change: Partial<ChatAutoReplies[ChatParty]>) => {
    edits.current++;
    setSaved(false);
    setDraft((d) => ({ ...d, [party]: { ...d[party], ...change } }));
  };
  const ready = CHAT_PARTIES.every((p) => chatAutoReplyProblem(draft[p]) === null);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">الرد التلقائي</h1>
        <p className="text-sm text-tw-ink-2">
          رسالة تصل تلقائياً مرة واحدة مع أول رسالة في كل محادثة دعم جديدة، أو أول رسالة بعد إغلاق المحادثة. لا تُحسب رداً من فريق الدعم: تبقى المحادثة بانتظار الرد.
        </p>
      </div>
      {CHAT_PARTIES.map((party) => (
        <Side key={party} party={party} value={draft[party]} disabled={!editable} onChange={(change) => set(party, change)} />
      ))}
      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      {editable ? (
        <div className="flex items-center gap-4">
          <Button
            disabled={!ready}
            loading={save.isPending}
            className="min-w-40"
            onClick={() => {
              const sent = edits.current;
              save.mutate(draft, { onSuccess: () => setSaved(edits.current === sent) });
            }}
          >
            حفظ
          </Button>
          {saved ? (
            <p role="status" className="text-sm font-semibold text-tw-ok">
              تم حفظ التغييرات
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Side({
  party,
  value,
  disabled,
  onChange,
}: {
  party: ChatParty;
  value: ChatAutoReplies[ChatParty];
  disabled: boolean;
  onChange: (change: Partial<ChatAutoReplies[ChatParty]>) => void;
}) {
  const textId = useId();
  const { title, hint } = SIDES[party];
  const empty = chatAutoReplyProblem(value) === 'empty';
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">{title}</h2>
          <p className="text-sm text-tw-ink-2">{hint}</p>
        </div>
        <Switch label="مفعّل" checked={value.enabled} disabled={disabled} onChange={(enabled) => onChange({ enabled })} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-medium text-tw-ink">
          نص الرسالة
        </label>
        <textarea
          id={textId}
          value={value.text}
          maxLength={CHAT.textMax}
          rows={4}
          disabled={disabled}
          onChange={(e) => onChange({ text: e.target.value })}
          className="resize-none rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
        />
        {empty ? <ErrorLine>اكتب نص الرسالة أو أوقف الرد التلقائي.</ErrorLine> : null}
      </div>
    </section>
  );
}
