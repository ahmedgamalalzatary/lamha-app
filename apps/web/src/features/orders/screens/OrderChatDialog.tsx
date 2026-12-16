'use client';

import { type AdminOrder, quickText } from '@tawsela/shared';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Dialog, LoadState } from '@/components/ui';
import { useOrderChat } from '../api/orders';

const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/**
 * محادثة المندوب والعميل (B3, orders.chat.read): read-only, oldest at the top like the apps. The
 * customer's messages on the start side in white, the driver's on the end side in orange.
 */
export function OrderChatDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const chat = useOrderChat(order.id);
  return (
    <Dialog title={`محادثة المندوب والعميل #${order.code}`} onClose={onClose}>
      {chat.isPending || chat.isError ? (
        <LoadState error={chat.isError ? errorMessage(chat.error) : undefined} onRetry={() => void chat.refetch()} />
      ) : chat.data.messages.length === 0 ? (
        <p className="py-6 text-center text-sm text-tw-ink-2">لا توجد رسائل</p>
      ) : (
        <ul className="flex max-h-[60vh] flex-col gap-2 overflow-y-auto rounded-xl bg-tw-surface p-3">
          {[...chat.data.messages].reverse().map((m) => {
            const driver = m.from === 'driver';
            return (
              <li key={m.id} className={`flex ${driver ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-2xl px-4 py-2 text-sm ${driver ? 'bg-tw text-white' : 'bg-white text-tw-ink shadow-sm'}`}>
                  <p className={`mb-1 text-xs font-semibold ${driver ? 'text-white/85' : 'text-tw-ink-2'}`}>{`${m.name || 'حساب محذوف'} · ${driver ? 'المندوب' : 'العميل'}`}</p>
                  {m.photos.length ? (
                    <div className="mb-1 flex flex-wrap gap-2">
                      {m.photos.map((photo, i) => (
                        <a key={photo} href={mediaUrl(photo)} target="_blank" rel="noreferrer" aria-label={`صورة ${i + 1}`}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={mediaUrl(photo)} alt="" className="size-24 rounded-lg bg-tw-input object-cover" />
                        </a>
                      ))}
                    </div>
                  ) : null}
                  {m.quick ? <p>{quickText(m.quick, 'ar')}</p> : null}
                  {m.text ? <p className="whitespace-pre-wrap">{m.text}</p> : null}
                  <p className={`mt-1 text-[11px] ${driver ? 'text-white/75' : 'text-tw-ink-2'}`} dir="ltr">
                    {time(m.createdAt)}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {chat.data && !chat.data.open ? <p className="mt-3 text-center text-xs text-tw-ink-2">المحادثة مقفولة: الطلب لسه ما اتعينلوش مندوب أو خلص</p> : null}
    </Dialog>
  );
}
