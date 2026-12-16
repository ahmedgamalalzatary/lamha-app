'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type AdminChat, type ChatMessage, type ChatStatus, formatMoney, orderStatusLabel } from '@tawsela/shared';
import { MessagesSquare, ReceiptText } from 'lucide-react';
import { useEffect, useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Button, Dialog, EmptyState, ErrorLine, LoadState, Pill } from '@/components/ui';
import { CHATS, markRead, useChats, useChatStatus, useReply, useThread } from '../api/chat';
import { useChatLive } from '../hooks/live';

const TABS = [
  { key: 'open', label: 'مفتوحة' },
  { key: 'closed', label: 'مغلقة' },
] as const;

/** 01xxxxxxxxx → 201xxxxxxxxx for wa.me. */
const whatsapp = (phone: string) => `https://wa.me/2${phone.replace(/\D/g, '')}`;
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/**
 * العملاء › المحادثات (L12 #15) [Open: name and layout ours, the orders table's look]: the customers'
 * live support chats. The inbox on the side (open or closed, the latest first, unread counts), the
 * thread beside it with the attached orders, the answer box, and إغلاق المحادثة / إعادة فتح.
 */
export function ChatsPage({ initialChat = null }: { initialChat?: number | null }) {
  useChatLive();
  const [status, setStatus] = useState<ChatStatus>('open');
  // A2: the admin bell's link opens its chat.
  const [openId, setOpenId] = useState<number | null>(initialChat);
  const chats = useChats(status);
  const rows = chats.data?.pages.flat() ?? [];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">المحادثات</h1>
      <div role="tablist" className="flex flex-wrap gap-6 border-b border-tw-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={status === t.key}
            onClick={() => setStatus(t.key)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${status === t.key ? 'border-tw text-tw' : 'border-transparent text-tw-ink-2 hover:text-tw'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {chats.isPending || chats.isError ? (
        <LoadState error={chats.isError ? errorMessage(chats.error) : undefined} onRetry={() => void chats.refetch()} />
      ) : rows.length === 0 && openId === null ? (
        <EmptyState icon={MessagesSquare} title={status === 'open' ? 'لا توجد محادثات مفتوحة' : 'لا توجد محادثات مغلقة'} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="flex flex-col gap-3">
            <ul aria-label="المحادثات" className="flex flex-col overflow-hidden rounded-xl border border-tw-line">
              {rows.map((c) => (
                <li key={c.id}>
                  <ChatItem chat={c} selected={c.id === openId} onOpen={() => setOpenId(c.id)} />
                </li>
              ))}
            </ul>
            {chats.hasNextPage ? (
              <Button tone="soft" loading={chats.isFetchingNextPage} onClick={() => void chats.fetchNextPage()}>
                عرض المزيد
              </Button>
            ) : null}
          </div>
          {openId === null ? <p className="self-center text-center text-sm text-tw-ink-2">اختر محادثة لعرضها</p> : <Thread key={openId} id={openId} />}
        </div>
      )}
    </div>
  );
}

/** A store writes as its partner; the team knows it by the store's name. */
const shownName = (c: AdminChat) => c.customer.store ?? c.customer.name;

function ChatItem({ chat: c, selected, onOpen }: { chat: AdminChat; selected: boolean; onOpen: () => void }) {
  const last = c.last.text || (c.last.photos ? 'صورة' : '');
  const who = c.customer.store ? `${c.customer.store}، متجر` : c.customer.name;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      aria-label={c.unread ? `${who}، ${c.unread} غير مقروءة` : who}
      className={`flex w-full items-start gap-3 border-b border-tw-line px-4 py-3 text-start last:border-b-0 ${selected ? 'bg-tw-50' : 'hover:bg-tw-surface'}`}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-2">
            <span className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>{shownName(c)}</span>
            {c.customer.store ? <Pill tone="muted">متجر</Pill> : null}
          </span>
          <span className="shrink-0 text-xs text-tw-ink-2" dir="ltr">
            {time(c.last.at)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm text-tw-ink-2">{c.last.from === 'admin' ? `أنت: ${last}` : last}</span>
          {c.unread ? <span className="grid min-w-6 shrink-0 place-items-center rounded-full bg-tw px-1.5 text-xs font-bold text-white">{c.unread}</span> : null}
        </div>
      </div>
    </button>
  );
}

function Thread({ id }: { id: number }) {
  const client = useQueryClient();
  const thread = useThread(id);
  const reply = useReply(id);
  const setStatus = useChatStatus(id);
  const [text, setText] = useState('');
  const [order, setOrder] = useState<ChatMessage['order']>(null);
  const chat = thread.data?.pages[0]?.chat;
  // Oldest first on the page; the API pages newest first.
  const messages = (thread.data?.pages.flatMap((p) => p.messages) ?? []).slice().reverse();

  const unread = chat?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) void markRead(id).then(() => client.invalidateQueries({ queryKey: CHATS }), () => undefined);
  }, [unread, id, client]);

  if (thread.isPending || thread.isError) {
    return <LoadState error={thread.isError ? errorMessage(thread.error) : undefined} onRetry={() => void thread.refetch()} />;
  }
  const closed = chat!.status === 'closed';
  const send = () => reply.mutate(text.trim(), { onSuccess: () => setText('') });

  return (
    <section aria-label={`محادثة ${shownName(chat!)}`} className="flex min-h-[32rem] flex-col rounded-xl border border-tw-line">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-tw-line px-4 py-3">
        <div>
          <div className="flex items-center gap-2 font-bold">
            {shownName(chat!)}
            {chat!.customer.store ? <Pill tone="muted">متجر</Pill> : null}
            {closed ? <Pill tone="muted">مغلقة</Pill> : null}
          </div>
          {chat!.customer.store ? <div className="text-sm text-tw-ink-2">{chat!.customer.name}</div> : null}
          <div className="flex items-center gap-3 text-sm text-tw-ink-2" dir="ltr">
            <a href={`tel:${chat!.customer.phone}`}>{chat!.customer.phone}</a>
            <a href={whatsapp(chat!.customer.phone)} target="_blank" rel="noreferrer" aria-label={`واتساب ${chat!.customer.phone}`} className="text-tw-ok">
              واتساب
            </a>
          </div>
        </div>
        <Button tone="soft" loading={setStatus.isPending} onClick={() => setStatus.mutate(closed ? 'open' : 'closed')}>
          {closed ? 'إعادة فتح' : 'إغلاق المحادثة'}
        </Button>
      </header>

      <ol aria-label="الرسائل" className="flex flex-1 flex-col gap-2 overflow-y-auto bg-tw-surface px-4 py-4">
        {thread.hasNextPage ? (
          <li className="self-center">
            <Button tone="soft" loading={thread.isFetchingNextPage} onClick={() => void thread.fetchNextPage()}>
              رسائل أقدم
            </Button>
          </li>
        ) : null}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} onOrder={() => setOrder(m.order)} />
        ))}
      </ol>

      <div className="flex flex-col gap-2 border-t border-tw-line p-3">
        {reply.error ? <ErrorLine>{errorMessage(reply.error)}</ErrorLine> : null}
        <div className="flex items-end gap-2">
          <textarea
            aria-label="الرد"
            placeholder="اكتب ردك"
            value={text}
            maxLength={1000}
            rows={2}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && text.trim()) send();
            }}
            className="min-h-12 flex-1 resize-none rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
          />
          <Button disabled={!text.trim()} loading={reply.isPending} onClick={send}>
            إرسال
          </Button>
        </div>
      </div>

      {order ? (
        <Dialog title={`الطلب #${order.code}`} onClose={() => setOrder(null)}>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-tw-ink-2">المتجر</dt>
            <dd className="font-semibold">{order.store}</dd>
            <dt className="text-tw-ink-2">الحالة</dt>
            <dd className="font-semibold">{orderStatusLabel(order.status)}</dd>
            <dt className="text-tw-ink-2">الإجمالي</dt>
            <dd className="font-semibold">{formatMoney(order.total)}</dd>
          </dl>
        </Dialog>
      ) : null}
    </section>
  );
}

/** The customer's messages on the start side in white, the team's on the end side in orange. */
function Bubble({ message: m, onOrder }: { message: ChatMessage; onOrder: () => void }) {
  const team = m.from === 'admin';
  return (
    <li className={`flex ${team ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${team ? 'bg-tw text-white' : 'bg-white text-tw-ink shadow-sm'}`}>
        {m.order ? (
          <button
            type="button"
            onClick={onOrder}
            className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${team ? 'bg-tw-700' : 'bg-tw-50 text-tw-700'}`}
          >
            <ReceiptText className="size-3.5" aria-hidden />
            طلب #{m.order.code}
          </button>
        ) : null}
        {m.photos.length ? (
          <div className="mb-1 flex flex-wrap gap-2">
            {m.photos.map((photo, i) => (
              <a key={photo} href={mediaUrl(photo)} target="_blank" rel="noreferrer" aria-label={`صورة ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(photo)} alt="" className="size-28 rounded-lg bg-tw-input object-cover" />
              </a>
            ))}
          </div>
        ) : null}
        {m.text ? <p className="whitespace-pre-wrap">{m.text}</p> : null}
        <p className={`mt-1 text-[11px] ${team ? 'text-white/75' : 'text-tw-ink-2'}`} dir="ltr">
          {time(m.createdAt)}
        </p>
      </div>
    </li>
  );
}
