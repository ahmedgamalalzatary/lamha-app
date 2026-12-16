'use client';

import { type AdminRating, type AdminTicket, ratingTagLabel, REVIEW_REPLY, REVIEW_REPORT_LABELS, TICKET_STATUS_LABELS, type TicketType } from '@tawsela/shared';
import { MessageSquareWarning, Star } from 'lucide-react';
import { useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { type Column, DataTable } from '@/components/DataTable';
import { Button, EmptyState, ErrorLine, LoadState, Pill } from '@/components/ui';
import { useCan } from '@/features/auth/permissions';
import { useRatings, useSetRatingHidden, useSetRatingReply, useTicketAction, useTickets } from '../api/support';

const TABS = [
  { key: 'complaint', label: 'الشكاوى' },
  { key: 'suggestion', label: 'الاقتراحات' },
  { key: 'ratings', label: 'التقييمات' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** 01xxxxxxxxx → 201xxxxxxxxx for wa.me. */
const whatsapp = (phone: string) => `https://wa.me/2${phone.replace(/\D/g, '')}`;
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/**
 * العملاء › الشكاوى والاقتراحات (contract §11) [Open: not captured; the orders table's look]. The admin
 * reads each one, calls or WhatsApps the customer, and marks it done; there is no reply in the app
 * [Owner, 2026-11-25]. التقييمات lists the customers' ratings; the admin alone replies under one, in
 * public ("رد وصّل"), and the store owner only reads [Owner, 2026-12-03].
 */
export function ComplaintsPage() {
  const [tab, setTab] = useState<Tab>('complaint');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">الشكاوى والاقتراحات</h1>
      <div role="tablist" className="flex flex-wrap gap-6 border-b border-tw-line">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${tab === t.key ? 'border-tw text-tw' : 'border-transparent text-tw-ink-2 hover:text-tw'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'ratings' ? <Ratings /> : <Tickets key={tab} type={tab} />}
    </div>
  );
}

function Tickets({ type }: { type: TicketType }) {
  const tickets = useTickets(type);
  if (tickets.isPending || tickets.isError) {
    return <LoadState error={tickets.isError ? errorMessage(tickets.error) : undefined} onRetry={() => void tickets.refetch()} />;
  }
  if (tickets.data.length === 0) return <EmptyState icon={MessageSquareWarning} title={type === 'complaint' ? 'لا توجد شكاوى' : 'لا توجد اقتراحات'} />;
  const rows = tickets.data;
  const columns: (Column<AdminTicket> | false)[] = [
    { key: 'id', label: 'الرقم', kind: 'number', value: (t) => t.id, render: (t) => <span dir="ltr">#{t.id}</span> },
    { key: 'name', label: 'الاسم', value: (t) => t.customer.name, render: (t) => <span className="font-semibold">{t.customer.name}</span> },
    // A delivery man's complaint or suggestion (§10) [Derived].
    rows.some((t) => t.customer.role === 'driver') && {
      key: 'role',
      label: 'الحساب',
      value: (t) => (t.customer.role === 'driver' ? 'مندوب' : 'عميل'),
      render: (t) => <Pill tone={t.customer.role === 'driver' ? 'muted' : 'ok'}>{t.customer.role === 'driver' ? 'مندوب' : 'عميل'}</Pill>,
    },
    {
      key: 'phone',
      label: 'الموبايل',
      value: (t) => t.customer.phone,
      render: (t) => (
        <a href={`tel:${t.customer.phone}`} dir="ltr" className="hover:text-tw">
          {t.customer.phone}
        </a>
      ),
    },
    {
      key: 'whatsapp',
      label: 'واتساب',
      render: (t) => (
        <a href={whatsapp(t.customer.phone)} target="_blank" rel="noreferrer" aria-label={`واتساب ${t.customer.phone}`} className="font-semibold text-tw-ok hover:underline">
          واتساب
        </a>
      ),
    },
    { key: 'text', label: type === 'complaint' ? 'الشكوى' : 'الاقتراح', wrap: true, value: (t) => t.text },
    // The problem items and photos the customer picked (L4 #13).
    rows.some((t) => t.items.length) && {
      key: 'items',
      label: 'العناصر',
      value: (t) => t.items.join('، ') || null,
      render: (t) =>
        t.items.length ? (
          <div className="flex flex-wrap gap-1">
            {t.items.map((item) => (
              <Pill key={item} tone="danger">
                {item}
              </Pill>
            ))}
          </div>
        ) : (
          '—'
        ),
    },
    rows.some((t) => t.photos.length) && {
      key: 'photos',
      label: 'الصور',
      render: (t) =>
        t.photos.length ? (
          <div className="flex gap-2">
            {t.photos.map((photo, i) => (
              <a key={photo} href={mediaUrl(photo)} target="_blank" rel="noreferrer" aria-label={`صورة الشكوى ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(photo)} alt="" className="size-12 rounded-lg bg-tw-input object-cover" />
              </a>
            ))}
          </div>
        ) : (
          '—'
        ),
    },
    {
      key: 'order',
      label: 'الطلب',
      value: (t) => t.order?.code ?? null,
      render: (t) =>
        t.order ? (
          <span className="font-semibold" dir="ltr">
            #{t.order.code}
          </span>
        ) : (
          <span className="text-tw-ink-2">عامة</span>
        ),
    },
    { key: 'store', label: 'المتجر', value: (t) => t.order?.store ?? null },
    { key: 'date', label: 'التاريخ', value: (t) => t.createdAt, render: (t) => <span dir="ltr">{when(t.createdAt)}</span> },
    {
      key: 'status',
      label: 'الحالة',
      value: (t) => TICKET_STATUS_LABELS[t.status],
      render: (t) => <Pill tone={t.status === 'done' ? 'ok' : t.status === 'taken' ? 'muted' : 'danger'}>{TICKET_STATUS_LABELS[t.status]}</Pill>,
    },
    // B2: the admin who took it.
    { key: 'handler', label: 'المستلم', value: (t) => t.handler?.name ?? null },
    { key: 'actions', label: 'العمليات', render: (t) => <TicketActions ticket={t} /> },
  ];
  return <DataTable label={type === 'complaint' ? 'الشكاوى' : 'الاقتراحات'} columns={columns.filter((c) => c !== false)} rows={rows} rowKey={(t) => t.id} />;
}

/** B2: a new ticket is taken first ("استلام", with tickets.take); a taken one is closed ("تم الحل", with tickets.done). */
export function TicketActions({ ticket: t }: { ticket: Pick<AdminTicket, 'id' | 'status'> }) {
  const act = useTicketAction();
  const can = useCan();
  const button =
    t.status === 'open' ? (
      can('tickets.take') ? (
        <Button tone="soft" className="h-9 px-4" loading={act.isPending} onClick={() => act.mutate({ id: t.id, action: 'take' })}>
          استلام
        </Button>
      ) : null
    ) : t.status === 'taken' ? (
      can('tickets.done') ? (
        <Button tone="soft" className="h-9 px-4" loading={act.isPending} onClick={() => act.mutate({ id: t.id, action: 'done' })}>
          تم الحل
        </Button>
      ) : null
    ) : can('tickets.done') ? (
      <button type="button" disabled={act.isPending} onClick={() => act.mutate({ id: t.id, action: 'reopen' })} className="text-sm font-semibold text-tw-ink-2 hover:text-tw">
        إعادة فتح
      </button>
    ) : null;
  return (
    <div className="flex flex-col items-start gap-1">
      {button}
      {act.error ? <ErrorLine>{errorMessage(act.error)}</ErrorLine> : null}
    </div>
  );
}

const RATING_COLUMNS: Column<AdminRating>[] = [
  { key: 'name', label: 'العميل', value: (r) => r.customer.name, render: (r) => <span className="font-semibold">{r.customer.name}</span> },
  { key: 'phone', label: 'الموبايل', value: (r) => r.customer.phone, render: (r) => <span dir="ltr">{r.customer.phone}</span> },
  { key: 'store', label: 'المتجر', value: (r) => r.store.name },
  {
    key: 'order',
    label: 'الطلب',
    value: (r) => r.order.code,
    render: (r) => (
      <span className="font-semibold" dir="ltr">
        #{r.order.code}
      </span>
    ),
  },
  {
    key: 'stars',
    label: 'التقييم',
    kind: 'number',
    value: (r) => r.stars,
    render: (r) => (
      <span role="img" aria-label={`${r.stars} من 5 نجوم`} className="flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={`size-4 ${n <= r.stars ? 'fill-tw text-tw' : 'text-tw-line'}`} aria-hidden />
        ))}
      </span>
    ),
  },
  {
    key: 'tags',
    label: 'الأسباب',
    value: (r) => r.tags.map((tag) => ratingTagLabel(tag)).join('، ') || null,
    render: (r) =>
      r.tags.length ? (
        <div className="flex flex-wrap gap-1">
          {r.tags.map((tag) => (
            <Pill key={tag} tone={r.stars <= 3 ? 'danger' : 'ok'}>
              {ratingTagLabel(tag)}
            </Pill>
          ))}
        </div>
      ) : (
        '—'
      ),
  },
  { key: 'text', label: 'التعليق', wrap: true, value: (r) => r.text || null },
  { key: 'date', label: 'التاريخ', value: (r) => r.createdAt, render: (r) => <span dir="ltr">{when(r.createdAt)}</span> },
  // S4: what customers reported, and whether the store page shows it.
  {
    key: 'reports',
    label: 'البلاغات',
    kind: 'number',
    value: (r) => r.reports.count,
    render: (r) =>
      r.reports.count ? (
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-tw-danger">{r.reports.count} بلاغ</span>
          <div className="flex flex-wrap gap-1">
            {[...new Set(r.reports.reasons)].map((reason) => (
              <Pill key={reason} tone="danger">
                {REVIEW_REPORT_LABELS[reason].ar}
              </Pill>
            ))}
          </div>
        </div>
      ) : (
        '—'
      ),
  },
  {
    key: 'shown',
    label: 'في صفحة المحل',
    value: (r) => (r.hidden ? 'مخفي' : 'ظاهر'),
    render: (r) => <Pill tone={r.hidden ? 'muted' : 'ok'}>{r.hidden ? 'مخفي' : 'ظاهر'}</Pill>,
  },
  { key: 'reply', label: 'رد وصّل', wrap: true, value: (r) => r.reply, render: (r) => <RatingReply rating={r} /> },
  { key: 'actions', label: 'العمليات', render: (r) => <RatingActions rating={r} /> },
];

/** "رد وصّل": the reply everyone sees under the review; رد or عدّل الرد opens the box, امسح الرد removes it. */
function RatingReply({ rating: r }: { rating: AdminRating }) {
  const save = useSetRatingReply();
  const [text, setText] = useState<string | null>(null);
  const ready = text !== null && text.trim().length >= REVIEW_REPLY.min && text.trim().length <= REVIEW_REPLY.max;
  const error = save.isError ? (
    <p role="alert" className="text-xs font-medium text-tw-danger">
      {errorMessage(save.error)}
    </p>
  ) : null;
  if (text !== null) {
    return (
      <div className="flex min-w-56 flex-col gap-2">
        <textarea
          aria-label="رد وصّل"
          value={text}
          maxLength={REVIEW_REPLY.max}
          rows={3}
          autoFocus
          onChange={(e) => setText(e.target.value)}
          className="resize-none rounded-xl bg-tw-input px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-tw/40"
        />
        {error}
        <div className="flex items-center gap-3">
          <Button className="h-9 px-4" disabled={!ready} loading={save.isPending} onClick={() => save.mutate({ id: r.id, reply: text.trim() }, { onSuccess: () => setText(null) })}>
            انشر الرد
          </Button>
          <button
            type="button"
            onClick={() => {
              save.reset();
              setText(null);
            }}
            className="text-sm font-semibold text-tw-ink-2 hover:text-tw"
          >
            إلغاء
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1">
      {r.reply ? <p className="text-sm">{r.reply}</p> : null}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => {
            save.reset();
            setText(r.reply ?? '');
          }}
          className="text-sm font-semibold text-tw hover:underline"
        >
          {r.reply ? 'عدّل الرد' : 'رد'}
        </button>
        {r.reply ? (
          <button type="button" disabled={save.isPending} onClick={() => save.mutate({ id: r.id, reply: null })} className="text-sm font-semibold text-tw-danger hover:underline">
            امسح الرد
          </button>
        ) : null}
      </div>
      {error}
    </div>
  );
}

/** إخفاء hides the review from the store page (its stars still count); إظهار brings it back. Both are logged. */
function RatingActions({ rating: r }: { rating: AdminRating }) {
  const setHidden = useSetRatingHidden();
  return (
    <div className="flex flex-col items-start gap-1">
      <Button tone="soft" className="h-9 px-4" loading={setHidden.isPending} onClick={() => setHidden.mutate({ id: r.id, hidden: !r.hidden })}>
        {r.hidden ? 'إظهار' : 'إخفاء'}
      </Button>
      {setHidden.isError ? (
        <p role="alert" className="text-xs font-medium text-tw-danger">
          {errorMessage(setHidden.error)}
        </p>
      ) : null}
    </div>
  );
}

function Ratings() {
  const [reported, setReported] = useState(false);
  const ratings = useRatings(reported);
  const filter = (
    <label className="flex w-fit items-center gap-2 text-sm font-semibold">
      <input type="checkbox" checked={reported} onChange={(e) => setReported(e.target.checked)} className="size-4 accent-tw" />
      المُبلَّغ عنها بس
    </label>
  );
  return (
    <div className="flex flex-col gap-4">
      {filter}
      {ratings.isPending || ratings.isError ? (
        <LoadState error={ratings.isError ? errorMessage(ratings.error) : undefined} onRetry={() => void ratings.refetch()} />
      ) : ratings.data.length === 0 ? (
        <EmptyState icon={Star} title={reported ? 'لا توجد تقييمات مُبلَّغ عنها' : 'لا توجد تقييمات'} />
      ) : (
        <DataTable label="التقييمات" columns={RATING_COLUMNS} rows={ratings.data} rowKey={(r) => r.id} />
      )}
    </div>
  );
}
