'use client';

import { useQueryClient } from '@tanstack/react-query';
import { type AdminChat, CHAT, type ChatAbout, type ChatMessage, type ChatParty, type ChatStatus, formatMoney, orderStatusLabel } from '@tawsela/shared';
import { ImagePlus, MessagesSquare, ReceiptText, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Button, Dialog, EmptyState, ErrorLine, LoadState, Pill } from '@/components/ui';
import { CHATS, markRead, useChatAbout, useChats, useChatStatus, useChatUnread, useReply, useThread, useWriteAbout } from '../api/chat';
import { keepPhotos, partyTabs } from '../chat-logic';
import { useChatLive } from '../hooks/live';

const TABS = [
  { key: 'open', label: 'مفتوحة' },
  { key: 'closed', label: 'مغلقة' },
] as const;

/** 01xxxxxxxxx → 201xxxxxxxxx for wa.me. */
const whatsapp = (phone: string) => `https://wa.me/2${phone.replace(/\D/g, '')}`;
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/**
 * العملاء › المحادثات (L12 #15) [Open: name and layout ours, the orders table's look]: the live
 * support chats. B1: العملاء (customers and stores) and المناديب in their own tabs, each shown only
 * with its key, with the count of threads waiting. The inbox on the side (open or closed, the latest
 * first, unread counts), the thread beside it with the attached orders and photos, the answer box
 * (words and up to 3 photos), and إغلاق المحادثة / إعادة فتح. `about` (the orders table's headset, owner's
 * pick 2026-12-20): the person's thread, or a new one, with the order pinned to the next message.
 */
export function ChatsPage({ initialChat = null, about = null }: { initialChat?: number | null; about?: { user: number; order: number } | null }) {
  useChatLive();
  const unread = useChatUnread();
  const tabs = partyTabs(unread.data);
  const [picked, setParty] = useState<ChatParty | null>(null);
  const party = picked ?? tabs[0]?.party ?? null;
  const [status, setStatus] = useState<ChatStatus>('open');
  // A2: the admin bell's link opens its chat.
  const [openId, setOpenId] = useState<number | null>(initialChat);
  const chats = useChats(party, status);
  const rows = chats.data?.pages.flat() ?? [];
  const found = useChatAbout(about);
  const [pin, setPin] = useState<ChatAbout | null>(null);
  const [tookAbout, setTookAbout] = useState(false);
  // Once, when the order's person is known: their thread (or none yet) on their side's tab.
  if (found.data && !tookAbout) {
    setTookAbout(true);
    setPin(found.data);
    setOpenId(found.data.chatId);
    setParty(found.data.party);
  }

  if (unread.isPending || unread.isError) {
    return <LoadState error={unread.isError ? errorMessage(unread.error) : undefined} onRetry={() => void unread.refetch()} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">المحادثات</h1>
      {tabs.length > 1 ? (
        <div role="tablist" aria-label="نوع المحادثة" className="flex flex-wrap gap-2">
          {tabs.map((t) => (
            <button
              key={t.party}
              type="button"
              role="tab"
              aria-selected={party === t.party}
              aria-label={t.waiting ? `${t.label}، ${t.waiting} بانتظار الرد` : t.label}
              onClick={() => {
                setParty(t.party);
                setOpenId(null);
                setPin(null);
              }}
              className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold ${party === t.party ? 'bg-tw text-white' : 'bg-tw-50 text-tw-700 hover:bg-tw-100'}`}
            >
              {t.label}
              {t.waiting ? <span className={`grid min-w-6 place-items-center rounded-full px-1.5 text-xs font-bold ${party === t.party ? 'bg-white text-tw' : 'bg-tw text-white'}`}>{t.waiting}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
      <div role="tablist" aria-label="حالة المحادثة" className="flex flex-wrap gap-6 border-b border-tw-line">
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
      ) : rows.length === 0 && openId === null && !pin && !about ? (
        <EmptyState icon={MessagesSquare} title={status === 'open' ? 'لا توجد محادثات مفتوحة' : 'لا توجد محادثات مغلقة'} />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="flex flex-col gap-3">
            <ul aria-label="المحادثات" className="flex flex-col overflow-hidden rounded-xl border border-tw-line">
              {rows.map((c) => (
                <li key={c.id}>
                  <ChatItem
                    chat={c}
                    selected={c.id === openId}
                    onOpen={() => {
                      setOpenId(c.id);
                      setPin(null);
                    }}
                  />
                </li>
              ))}
            </ul>
            {chats.hasNextPage ? (
              <Button tone="soft" loading={chats.isFetchingNextPage} onClick={() => void chats.fetchNextPage()}>
                عرض المزيد
              </Button>
            ) : null}
          </div>
          {openId !== null ? (
            // The bell's link may open a thread of the other side: its tab follows it.
            <Thread key={openId} id={openId} onParty={(p) => p !== party && setParty(p)} pin={pin?.chatId === openId ? pin : null} onUnpin={() => setPin(null)} />
          ) : pin ? (
            <NewThread
              about={pin}
              onSent={(chatId) => {
                setPin(null);
                setOpenId(chatId);
              }}
            />
          ) : about && !tookAbout ? (
            <LoadState error={found.isError ? errorMessage(found.error) : undefined} onRetry={() => void found.refetch()} />
          ) : (
            <p className="self-center text-center text-sm text-tw-ink-2">اختر محادثة لعرضها</p>
          )}
        </div>
      )}
    </div>
  );
}

/** A store writes as its partner; the team knows it by the store's name. */
const shownName = (c: AdminChat) => c.customer.store ?? c.customer.name;

function ChatItem({ chat: c, selected, onOpen }: { chat: AdminChat; selected: boolean; onOpen: () => void }) {
  const last = c.last.text || (c.last.photos ? 'صورة' : '');
  const who = c.customer.store ? `${c.customer.store}، متجر` : c.party === 'driver' ? `${c.customer.name}، مندوب` : c.customer.name;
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
            {c.party === 'driver' ? <Pill tone="muted">مندوب</Pill> : null}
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

/** pin: the order from the orders table's headset, carried by the next message until removed. */
function Thread({ id, onParty, pin, onUnpin }: { id: number; onParty: (party: ChatParty) => void; pin: ChatAbout | null; onUnpin: () => void }) {
  const client = useQueryClient();
  const thread = useThread(id);
  const reply = useReply(id);
  const about = useWriteAbout({ user: pin?.person.id ?? 0, order: pin?.order.id ?? 0 });
  const sending = pin ? about : reply;
  const setStatus = useChatStatus(id);
  const [order, setOrder] = useState<ChatMessage['order']>(null);
  const [viewing, setViewing] = useState<{ src: string; name: string } | null>(null);
  const chat = thread.data?.pages[0]?.chat;

  const shownParty = chat?.party;
  useEffect(() => {
    if (shownParty) onParty(shownParty);
    // Once, when the thread first shows: switching tabs afterwards closes it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownParty]);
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
  // The pinned order goes with one message, then the box answers as before.
  const send = (draft: Draft, done: () => void) =>
    pin
      ? about.mutate(draft, {
          onSuccess: () => {
            done();
            onUnpin();
          },
        })
      : reply.mutate(draft, { onSuccess: done });

  return (
    <section aria-label={`محادثة ${shownName(chat!)}`} className="flex min-h-[32rem] flex-col rounded-xl border border-tw-line">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-tw-line px-4 py-3">
        <div>
          <div className="flex items-center gap-2 font-bold">
            {shownName(chat!)}
            {chat!.customer.store ? <Pill tone="muted">متجر</Pill> : null}
            {chat!.party === 'driver' ? <Pill tone="muted">مندوب</Pill> : null}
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
          <Bubble key={m.id} message={m} onOrder={() => setOrder(m.order)} onPhoto={(src, name) => setViewing({ src, name })} />
        ))}
      </ol>

      <Composer key={pin?.order.id ?? 0} pending={sending.isPending} error={sending.error} pinned={pin?.order ?? null} onUnpin={onUnpin} onSend={send} />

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

      {viewing ? (
        <Dialog title={viewing.name} onClose={() => setViewing(null)} wide>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={viewing.src} alt={viewing.name} className="mx-auto max-h-[70vh] rounded-lg object-contain" />
        </Dialog>
      ) : null}
    </section>
  );
}

/**
 * The team writes first about an order to someone who never wrote (owner's pick 2026-12-20): their
 * name and the order over an empty thread; the first message makes it.
 */
function NewThread({ about, onSent }: { about: ChatAbout; onSent: (chatId: number) => void }) {
  const write = useWriteAbout({ user: about.person.id, order: about.order.id });
  const name = about.person.store ?? about.person.name;
  return (
    <section aria-label={`محادثة جديدة مع ${name}`} className="flex min-h-[32rem] flex-col rounded-xl border border-tw-line">
      <header className="border-b border-tw-line px-4 py-3">
        <div className="flex items-center gap-2 font-bold">
          {name}
          {about.person.store ? <Pill tone="muted">متجر</Pill> : null}
          {about.party === 'driver' ? <Pill tone="muted">مندوب</Pill> : null}
          <Pill tone="muted">محادثة جديدة</Pill>
        </div>
        {about.person.store ? <div className="text-sm text-tw-ink-2">{about.person.name}</div> : null}
        <div className="text-sm text-tw-ink-2" dir="ltr">
          <a href={`tel:${about.person.phone}`}>{about.person.phone}</a>
        </div>
      </header>
      <p className="flex flex-1 items-center justify-center bg-tw-surface px-4 text-center text-sm text-tw-ink-2">
        {`مفيش رسائل لسه. أول رسالة هتبدأ المحادثة وهتوصل له كإشعار، ومعاها الطلب #${about.order.code}.`}
      </p>
      <Composer
        pending={write.isPending}
        error={write.error}
        pinned={about.order}
        onSend={(draft, done) =>
          write.mutate(draft, {
            onSuccess: (sent) => {
              done();
              onSent(sent.chatId);
            },
          })
        }
      />
    </section>
  );
}

type Draft = { text: string; photos: File[] };

/** The answer box: words and up to 3 photos, and the order the message is about while one is pinned. */
function Composer({
  pending,
  error,
  pinned,
  onUnpin,
  onSend,
}: {
  pending: boolean;
  error: unknown;
  pinned: ChatMessage['order'];
  onUnpin?: () => void;
  onSend: (draft: Draft, done: () => void) => void;
}) {
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const attachId = useId();
  const ready = !!text.trim() || photos.length > 0;
  const send = () =>
    onSend({ text: text.trim(), photos }, () => {
      setText('');
      setPhotos([]);
      setTooMany(false);
    });
  const attach = (files: File[]) => {
    const kept = keepPhotos(photos, files);
    setPhotos(kept.photos);
    setTooMany(kept.dropped > 0);
  };

  return (
      <div className="flex flex-col gap-2 border-t border-tw-line p-3">
        {error ? <ErrorLine>{errorMessage(error)}</ErrorLine> : null}
        {tooMany ? <ErrorLine>{`حد أقصى ${CHAT.photosMax} صور في الرد`}</ErrorLine> : null}
        {pinned ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1 rounded-full bg-tw-50 px-3 py-1 font-semibold text-tw-700">
              <ReceiptText className="size-4" aria-hidden />
              {`عن الطلب #${pinned.code}`}
            </span>
            {onUnpin ? (
              <button type="button" aria-label={`شيل الطلب #${pinned.code} من الرسالة`} disabled={pending} onClick={onUnpin} className="grid size-6 place-items-center rounded-full text-tw-ink-2 hover:bg-tw-input">
                <X className="size-3.5" aria-hidden />
              </button>
            ) : null}
          </div>
        ) : null}
        {photos.length ? (
          <ul aria-label="الصور المرفقة" className="flex flex-wrap gap-2">
            {photos.map((file, i) => (
              <li key={`${file.name}-${i}`} className="relative">
                <PhotoPreview file={file} />
                <button
                  type="button"
                  aria-label={`إزالة الصورة ${i + 1}`}
                  disabled={pending}
                  onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                  className="absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-tw-ink text-white"
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex items-end gap-2">
          <label
            htmlFor={attachId}
            title="إرفاق صور"
            className={`grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl bg-tw-50 text-tw-700 hover:bg-tw-100 ${photos.length >= CHAT.photosMax || pending ? 'pointer-events-none opacity-50' : ''}`}
          >
            <ImagePlus className="size-5" aria-hidden />
          </label>
          <input
            id={attachId}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            aria-label="إرفاق صور"
            disabled={photos.length >= CHAT.photosMax || pending}
            className="sr-only"
            onChange={(e) => {
              attach(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />
          <textarea
            aria-label="الرد"
            placeholder="اكتب ردك"
            value={text}
            maxLength={1000}
            rows={2}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ready) send();
            }}
            className="min-h-12 flex-1 resize-none rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
          />
          <Button disabled={!ready} loading={pending} onClick={send}>
            إرسال
          </Button>
        </div>
      </div>
  );
}

/** A picked photo before it goes up, read in the browser. */
function PhotoPreview({ file }: { file: File }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const reader = new FileReader();
    reader.onload = () => setSrc(typeof reader.result === 'string' ? reader.result : null);
    try {
      reader.readAsDataURL(file);
    } catch {
      // Not a readable file: the empty frame stays; the photo still goes up.
    }
    return () => reader.abort();
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="" className="size-16 rounded-lg bg-tw-input object-cover" /> : <div className="size-16 rounded-lg bg-tw-input" />;
}

/** The customer's messages on the start side in white, the team's on the end side in orange. */
function Bubble({ message: m, onOrder, onPhoto }: { message: ChatMessage; onOrder: () => void; onPhoto: (src: string, name: string) => void }) {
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
              <button key={photo} type="button" aria-label={`صورة ${i + 1}`} onClick={() => onPhoto(mediaUrl(photo), `صورة ${i + 1}`)}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(photo)} alt="" className="size-28 rounded-lg bg-tw-input object-cover" />
              </button>
            ))}
          </div>
        ) : null}
        {m.text ? <p className="whitespace-pre-wrap">{m.text}</p> : null}
        <p className={`mt-1 text-[11px] ${team ? 'text-white/75' : 'text-tw-ink-2'}`}>
          {m.auto ? 'رد تلقائي · ' : null}
          <span dir="ltr">{time(m.createdAt)}</span>
        </p>
      </div>
    </li>
  );
}
