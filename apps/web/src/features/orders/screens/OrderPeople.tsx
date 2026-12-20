'use client';

import type { AdminOrder } from '@tawsela/shared';
import { EllipsisVertical, Headset, MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Dialog } from '@/components/ui';
import { useCan } from '@/features/auth/permissions';
import { mapLink } from '../order-text';

export type Side = 'customer' | 'store';

/** A small grey box with an icon; greyed out when there is nowhere to go. */
const BOX = 'grid size-6 place-items-center rounded-md bg-tw-input text-tw-ink-2';

function Box({ label, href, outside, children }: { label: string; href: string | null; outside?: boolean; children: ReactNode }) {
  if (!href) {
    return (
      <span role="img" aria-label={label} title={label} className={`${BOX} opacity-40`}>
        {children}
      </span>
    );
  }
  return (
    <Link href={href} aria-label={label} title={label} {...(outside ? { target: '_blank', rel: 'noreferrer' } : {})} className={`${BOX} hover:bg-tw-50 hover:text-tw`}>
      {children}
    </Link>
  );
}

/** The support chat with someone on the order, about it (owner's pick 2026-12-20): theirs, or a new one. */
const chatAbout = (userId: number, o: AdminOrder) => `/customers/chats?to=${userId}&order=${o.id}`;

/** العميل and المزود in the orders table: call, place on the map, support chat and the rest of the details, over the name. */
export function PersonCell({ order: o, side, onMore }: { order: AdminOrder; side: Side; onMore: () => void }) {
  const can = useCan();
  const who = side === 'customer' ? o.customer : o.store;
  const kind = side === 'customer' ? 'العميل' : 'المتجر';
  const account = side === 'customer' ? o.customer.id : o.store.partnerId;
  const chat = can('chats.customers.read') && account !== null ? chatAbout(account, o) : null;
  return (
    <div className="mx-auto flex w-28 flex-col items-center gap-1.5">
      <div className="flex gap-1">
        <Box label={who.phone ? `اتصال بـ${kind} ${who.phone}` : `مفيش رقم لـ${kind}`} href={who.phone ? `tel:${who.phone}` : null}>
          <Phone className="size-3.5" aria-hidden />
        </Box>
        <Box label={who.location ? `موقع ${kind} على الخريطة` : `موقع ${kind} مش متسجل`} href={who.location ? mapLink(who.location) : null} outside>
          <MapPin className="size-3.5" aria-hidden />
        </Box>
        <Box label={chat ? `محادثة مع ${kind} عن الطلب #${o.code}` : `مفيش محادثة مع ${kind}`} href={chat}>
          <Headset className="size-3.5" aria-hidden />
        </Box>
        <button type="button" aria-label={`بيانات ${kind} للطلب #${o.code}`} title={`بيانات ${kind}`} onClick={onMore} className={`${BOX} hover:bg-tw-50 hover:text-tw`}>
          <EllipsisVertical className="size-3.5" aria-hidden />
        </button>
      </div>
      <span className="max-w-full truncate" title={who.name}>
        {who.name}
      </span>
    </div>
  );
}

/** الكابتن in the orders table: who carries it, his phone to call and a chat with him about the order. */
export function CaptainCell({ order: o, text }: { order: AdminOrder; text: string | null }) {
  const can = useCan();
  if (!o.driver) return <>{text ?? '—'}</>;
  return (
    <div className="mx-auto flex w-28 flex-col items-center gap-1.5">
      <div className="flex gap-1">
        <Box label={`اتصال بالكابتن ${o.driver.phone}`} href={`tel:${o.driver.phone}`}>
          <Phone className="size-3.5" aria-hidden />
        </Box>
        <Box label={can('chats.drivers.read') ? `محادثة مع الكابتن عن الطلب #${o.code}` : 'مفيش محادثة مع الكابتن'} href={can('chats.drivers.read') ? chatAbout(o.driver.id, o) : null}>
          <Headset className="size-3.5" aria-hidden />
        </Box>
      </div>
      <span className="max-w-full truncate" title={text ?? undefined}>
        {text}
      </span>
      <span className="text-xs text-tw-ink-2" dir="ltr">
        {o.driver.phone}
      </span>
    </div>
  );
}

/** The ⋮: the phone to read or copy, the written address, the map and the side's own page. */
export function PersonDialog({ order: o, side, onClose }: { order: AdminOrder; side: Side; onClose: () => void }) {
  const can = useCan();
  const customer = side === 'customer';
  const who = customer ? o.customer : o.store;
  const area = customer ? o.area : o.store.area;
  return (
    <Dialog title={customer ? 'بيانات العميل' : 'بيانات المتجر'} onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-sm">
        <Fact label="الاسم">{who.name}</Fact>
        <Fact label="الموبايل">
          {who.phone ? (
            <a href={`tel:${who.phone}`} dir="ltr" className="text-tw-700 hover:underline">
              {who.phone}
            </a>
          ) : (
            '—'
          )}
        </Fact>
        <Fact label="المنطقة">{area ?? '—'}</Fact>
        <Fact label="العنوان">{who.address || '—'}</Fact>
      </dl>
      <div className="flex flex-wrap gap-4 text-sm font-semibold text-tw-700">
        {who.location ? (
          <a href={mapLink(who.location)} target="_blank" rel="noreferrer" className="hover:underline">
            عرض الموقع
          </a>
        ) : null}
        {customer ? (
          <Link href={`/orders?customer=${o.customer.id}`} onClick={onClose} className="hover:underline">
            كل طلبات العميل
          </Link>
        ) : can('stores.read') ? (
          <Link href={`/stores/${o.store.id}`} className="hover:underline">
            صفحة المتجر
          </Link>
        ) : null}
      </div>
    </Dialog>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-tw-ink-2">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </>
  );
}
