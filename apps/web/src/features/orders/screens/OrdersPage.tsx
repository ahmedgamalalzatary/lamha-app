'use client';

import {
  ADMIN_CANCEL_REASONS,
  ADMIN_ORDERS_SEARCH_MAX,
  type AdminOrderCounts,
  type AdminOrder,
  CANCEL_PARTIES,
  CANCEL_PARTY_LABELS,
  type CancelParty,
  canAdminCancel,
  cancelReasonLabel,
  cashDue,
  formatMoney,
  type OrderStatus,
  orderStatusLabel,
  ORDER_STATUSES,
  type StatusStep,
  statusJump,
} from '@tawsela/shared';
import { Ban, Bike, Check, ChevronDown, ClipboardList, MessagesSquare, Pencil, ReceiptText, Search, Shuffle } from 'lucide-react';
import { CancelReasonFields, NO_REASON, reasonReady, type ReasonValue } from '@/components/CancelReasonFields';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiRequestError } from '@/core/api/create-api';
import { errorMessage } from '@/core/api/error-message';
import { type Column, DataTable } from '@/components/DataTable';
import { Button, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, SelectField, TextField } from '@/components/ui';
import { useAssignDriver } from '@/features/drivers/api/drivers';
import { useCan } from '@/features/auth/permissions';
import { useAdminOrderCounts, useAdminOrders, useAssignableDrivers, useCancelOrder, useOrderStatus } from '../api/orders';
import { OrderChatDialog } from './OrderChatDialog';
import { OrderEditDialog } from './OrderEditDialog';
import { CaptainCell, PersonCell, PersonDialog, type Side } from './OrderPeople';
import { OrderReceiptDialog } from './OrderReceipt';
import { cairoDate, cairoTime, deliveryText, sinceText, spanText } from '../order-text';

/** The statuses in the order flow, as the filter lists them; "بانتظار موافقة العميل" holds priced pharmacy requests (L7 #19). */
export const ORDER_TABS: OrderStatus[] = ['pending_review', 'awaiting_approval', 'preparing', 'out_for_delivery', 'ready', 'delivered', 'rejected', 'cancelled'];

/** The time now, moving every half minute: منذ stays right while the page is open. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

/** The value once it has stayed the same for `ms`: the search asks once the typing pauses. */
function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

/**
 * الطلبات (contract §11), one table (owner, 2026-12-20): a search that narrows the rows while typing and
 * the status filter beside it (several at once, each with its count), then Tawsilty's table as the owner
 * sent it (2026-12-18): the code with its flags and a red bar, its status, the actions, how long ago, when
 * it is wanted, who delivers, the zone, the time, the customer and the store with their buttons, the
 * captain, the handing over and the money. What an order's notes, wallet, points or cancel add comes
 * after, only when a row has it. 50 at a time, newest first. The search and the statuses stay in the
 * address. 🛵 gives an accepted delivery to a delivery man (Phase 13); 🧾 opens the receipt of any order.
 */
export function OrdersPage({ initialStatus = [], initialQ = '', customerId, orderId }: { initialStatus?: OrderStatus[]; initialQ?: string; customerId?: number; orderId?: number }) {
  const [statuses, setStatuses] = useState<OrderStatus[]>(initialStatus);
  const [text, setText] = useState(initialQ);
  const q = useSettled(text.trim(), 300);
  // A2: the bell's link shows its one order, whatever its status, until the search or filter is used.
  const [single, setSingle] = useState(orderId);
  const orders = useAdminOrders({ status: single === undefined ? statuses : [], q: single === undefined ? q : '', customerId, orderId: single });
  const counts = useAdminOrderCounts(q, customerId);
  const rows = orders.data?.pages.flat() ?? [];
  const customerName = rows[0]?.customer.name;
  const [assigning, setAssigning] = useState<AdminOrder | null>(null);
  const [cancelling, setCancelling] = useState<AdminOrder | null>(null);
  const [chatting, setChatting] = useState<AdminOrder | null>(null);
  const [moving, setMoving] = useState<AdminOrder | null>(null);
  const [editing, setEditing] = useState<AdminOrder | null>(null);
  const [receipt, setReceipt] = useState<AdminOrder | null>(null);
  const [person, setPerson] = useState<{ order: AdminOrder; side: Side } | null>(null);
  const can = useCan();
  const now = useNow();

  // The search and the statuses stay in the address (a refresh or a shared link shows the same rows),
  // written without a navigation so the box keeps its focus.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (q) params.set('q', q);
    else params.delete('q');
    if (statuses.length) params.set('status', statuses.join(','));
    else params.delete('status');
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${params.size ? `?${params}` : ''}`);
  }, [q, statuses]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">الطلبات</h1>
      {customerId !== undefined ? (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">{customerName ? `طلبات عميل واحد: ${customerName}` : 'طلبات عميل واحد'}</span>
          <Link href="/orders" className="font-semibold text-tw-700 hover:underline">
            كل العملاء
          </Link>
        </p>
      ) : null}
      {single !== undefined ? (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">طلب واحد #{100000 + single}</span>
          <button type="button" onClick={() => setSingle(undefined)} className="font-semibold text-tw-700 hover:underline">
            كل الطلبات
          </button>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex h-11 min-w-64 flex-1 items-center gap-2 rounded-xl bg-tw-input px-4 focus-within:ring-2 focus-within:ring-tw/40 sm:max-w-md">
          <Search className="size-4 shrink-0 text-tw-ink-2" aria-hidden />
          <input
            type="search"
            aria-label="بحث في الطلبات"
            placeholder="كود الطلب، اسم أو موبايل العميل أو الكابتن، المتجر"
            value={text}
            maxLength={ADMIN_ORDERS_SEARCH_MAX}
            onChange={(e) => {
              setText(e.target.value);
              setSingle(undefined);
            }}
            className="h-full w-full bg-transparent text-sm outline-none placeholder:text-tw-ink-2"
          />
          {orders.isFetching && !orders.isFetchingNextPage ? <span className="size-4 shrink-0 animate-spin rounded-full border-2 border-tw/30 border-t-tw" aria-hidden /> : null}
        </div>
        <StatusFilter
          picked={statuses}
          counts={counts.data}
          onChange={(next) => {
            setStatuses(next);
            setSingle(undefined);
          }}
        />
      </div>

      {orders.isPending || orders.isError ? (
        <LoadState error={orders.isError ? errorMessage(orders.error) : undefined} onRetry={() => void orders.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title={q || statuses.length ? 'لا توجد طلبات بالبحث ده' : 'لا توجد طلبات'} />
      ) : (
        <>
        <DataTable
          label="الطلبات"
          dense
          columns={orderColumns(rows, now, {
            assign: can('orders.assign') ? setAssigning : null,
            cancel: can('orders.cancel') ? setCancelling : null,
            chat: can('orders.chat.read') ? setChatting : null,
            status: can('orders.status') ? setMoving : null,
            edit: can('orders.update') ? setEditing : null,
            receipt: setReceipt,
            person: (order, side) => setPerson({ order, side }),
          })}
          rows={rows}
          rowKey={(o) => o.id}
          rowClassName={(o) => (flagsOf(o).length ? FLAGGED_ROW : '')}
        />
        {orders.hasNextPage ? (
          <Button tone="soft" className="self-center" loading={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()}>
            عرض المزيد
          </Button>
        ) : null}
        </>
      )}
      {assigning ? <AssignDriver order={assigning} onClose={() => setAssigning(null)} /> : null}
      {cancelling ? <CancelOrder order={cancelling} onClose={() => setCancelling(null)} /> : null}
      {chatting ? <OrderChatDialog order={chatting} onClose={() => setChatting(null)} /> : null}
      {moving ? <OrderStatusDialog order={moving} onClose={() => setMoving(null)} /> : null}
      {editing ? <OrderEditDialog order={editing} onClose={() => setEditing(null)} /> : null}
      {receipt ? <OrderReceiptDialog order={receipt} onClose={() => setReceipt(null)} /> : null}
      {person ? <PersonDialog order={person.order} side={person.side} onClose={() => setPerson(null)} /> : null}
    </div>
  );
}

/** الحالة beside the search: any statuses (none ticked = all), each with its count for the search shown. */
function StatusFilter({ picked, counts, onChange }: { picked: OrderStatus[]; counts: AdminOrderCounts | undefined; onChange: (next: OrderStatus[]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A click outside, or Escape, closes it.
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const total = counts ? ORDER_TABS.reduce((n, s) => n + counts[s], 0) : null;
  const shown = picked.length === 0 ? 'الكل' : picked.length === 1 ? orderStatusLabel(picked[0]!) : `${picked.length} حالات`;
  const toggle = (s: OrderStatus) => onChange(picked.includes(s) ? picked.filter((p) => p !== s) : ORDER_TABS.filter((t) => t === s || picked.includes(t)));
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold ${picked.length ? 'bg-tw text-white' : 'bg-tw-50 text-tw-700 hover:bg-tw-100'}`}
      >
        {`الحالة: ${shown}`}
        <ChevronDown className="size-4" aria-hidden />
      </button>
      {open ? (
        <div role="group" aria-label="الحالات" className="absolute start-0 top-12 z-20 flex w-64 flex-col gap-0.5 rounded-xl border border-tw-line bg-white p-2 shadow-lg">
          <FilterRow label="الكل" count={total} ticked={picked.length === 0} onClick={() => onChange([])} />
          <div className="my-1 border-t border-tw-line" />
          {ORDER_TABS.map((s) => (
            <FilterRow key={s} label={orderStatusLabel(s)} count={counts?.[s] ?? null} ticked={picked.includes(s)} onClick={() => toggle(s)} />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function FilterRow({ label, count, ticked, onClick }: { label: string; count: number | null; ticked: boolean; onClick: () => void }) {
  return (
    <button type="button" role="checkbox" aria-checked={ticked} aria-label={count === null ? label : `${label} ${count}`} onClick={onClick} className="flex items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-tw-surface">
      <span className={`grid size-4 shrink-0 place-items-center rounded border ${ticked ? 'border-tw bg-tw text-white' : 'border-tw-line'}`}>{ticked ? <Check className="size-3" aria-hidden /> : null}</span>
      <span className="flex-1 font-semibold">{label}</span>
      {count !== null ? <span className="min-w-6 rounded-full bg-tw-input px-1.5 text-center text-xs font-bold text-tw-ink-2">{count}</span> : null}
    </button>
  );
}

/** Needs one of the app's captains: a delivery the store does not bring itself. */
const needsCaptain = (o: AdminOrder) => o.mode === 'delivery' && o.deliveredBy === 'platform';
/** The admin may give it to one until it is delivered (C2: on its way too, a hand-over). */
const canAssign = (o: AdminOrder) => needsCaptain(o) && (o.status === 'preparing' || o.status === 'ready' || o.status === 'out_for_delivery');

/** C2: only a live order is edited; a delivered, cancelled or rejected one is over. */
const isLive = (o: AdminOrder) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'rejected';

/** The red bar beside a flagged row. */
/** Each status's pill in the الحالة column: live ones in color, the ended ones quiet. */
const STATUS_TONE: Record<OrderStatus, string> = {
  pending_review: 'bg-amber-100 text-amber-800',
  awaiting_approval: 'bg-amber-100 text-amber-800',
  preparing: 'bg-sky-100 text-sky-800',
  ready: 'bg-indigo-100 text-indigo-800',
  out_for_delivery: 'bg-tw-50 text-tw-700',
  delivered: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-tw-danger/10 text-tw-danger',
  cancelled: 'bg-tw-input text-tw-ink-2',
};

const FLAGGED_ROW = '[&>td:first-child]:border-s-4 [&>td:first-child]:border-s-tw-danger';

const flagsOf = (o: AdminOrder) => [...(o.hasDriver || !needsCaptain(o) ? [] : ['بدون كابتن']), ...(o.note.trim() ? ['ملاحظات'] : []), ...(o.late ? [`متأخر ${spanText(o.lateMinutes)}`] : [])];

/** Why it stopped (D1): what "غير ذلك" was, or the reason. */
const stoppedWhy = (o: AdminOrder) => (o.cancel ? (o.cancel.reason === 'other' && o.cancel.note ? o.cancel.note : cancelReasonLabel(o.cancel.reason)) : null);
/** The admin's note under a listed reason (an "غير ذلك" note is the reason itself). */
const stopNote = (o: AdminOrder) => (o.cancel && o.cancel.reason !== 'other' && o.cancel.note ? o.cancel.note : null);
const captainOf = (o: AdminOrder) => (o.mode === 'pickup' ? 'استلام من المحل' : o.deliveredBy === 'store' ? 'توصيل المتجر' : (o.driver?.name ?? null));

/** What a row's buttons open; null hides one (A1: the admin lacks its permission). */
interface Actions {
  assign: ((o: AdminOrder) => void) | null;
  cancel: ((o: AdminOrder) => void) | null;
  chat: ((o: AdminOrder) => void) | null;
  status: ((o: AdminOrder) => void) | null;
  edit: ((o: AdminOrder) => void) | null;
  receipt: (o: AdminOrder) => void;
  person: (o: AdminOrder, side: Side) => void;
}

/** A dot and a word on a light pill: الموعد and التوصيل. */
function Dotted({ tone, children }: { tone: 'ok' | 'orange' | 'ink'; children: ReactNode }) {
  const tones = { ok: 'bg-tw-ok-50 text-green-700', orange: 'bg-tw-50 text-tw', ink: 'bg-tw-input text-tw-ink' };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${tones[tone]}`}>• {children}</span>;
}

/** Two short lines, the second in grey. */
const Two = ({ first, second }: { first: ReactNode; second?: ReactNode }) => (
  <span className="inline-flex flex-col items-center gap-0.5">
    <span>{first}</span>
    {second ? <span className="text-tw-ink-2">{second}</span> : null}
  </span>
);

/** One fact per column; the last ones only when a row on the tab has them. */
function orderColumns(rows: AdminOrder[], now: number, on: Actions): Column<AdminOrder>[] {
  const any = (has: (o: AdminOrder) => unknown) => rows.some(has);
  const optional: (Column<AdminOrder> | false)[] = [
    any((o) => o.note.trim()) && { key: 'note', label: 'ملاحظات العميل', wrap: true, value: (o) => o.note.trim() || null, render: (o) => (o.note.trim() ? <span className="text-tw-danger">{o.note.trim()}</span> : '—') },
    any((o) => o.walletPaid > 0) && { key: 'wallet', label: 'من المحفظة', kind: 'money', value: (o) => (o.walletPaid > 0 ? o.walletPaid : null) },
    any((o) => o.pointsPaid > 0) && { key: 'points', label: 'بالنقاط', kind: 'money', value: (o) => (o.pointsPaid > 0 ? o.pointsPaid : null) },
    any((o) => o.cancel?.party) && { key: 'party', label: 'المسؤول عن الإلغاء', value: (o) => (o.cancel?.party ? CANCEL_PARTY_LABELS[o.cancel.party] : null) },
    any((o) => o.cancel) && { key: 'why', label: 'سبب الإلغاء', wrap: true, value: stoppedWhy, render: (o) => <span className="font-semibold text-tw-danger">{stoppedWhy(o) ?? '—'}</span> },
    any(stopNote) && { key: 'stop-note', label: 'ملاحظة الإلغاء', wrap: true, value: stopNote },
  ];
  return [
    {
      key: 'code',
      label: 'الكود',
      value: (o) => o.code,
      render: (o) => (
        <div className="flex flex-col items-center gap-1">
          <span className="text-sm font-semibold" dir="ltr">
            #{o.code}
          </span>
          {flagsOf(o).map((f) => (
            <span key={f} className="rounded-md bg-tw-danger/10 px-2 py-0.5 font-semibold text-tw-danger">
              {f}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'status',
      label: 'الحالة',
      value: (o) => orderStatusLabel(o.status),
      render: (o) => <span className={`whitespace-nowrap rounded-full px-2.5 py-1 font-semibold ${STATUS_TONE[o.status]}`}>{orderStatusLabel(o.status)}</span>,
    },
    { key: 'actions', label: 'العمليات', render: (o) => <RowActions order={o} on={on} /> },
    { key: 'since', label: 'منذ', value: (o) => new Date(o.createdAt).getTime(), render: (o) => sinceText(o.createdAt, now) },
    {
      key: 'when',
      label: 'الموعد',
      value: (o) => o.scheduledFor ?? '',
      render: (o) => (o.scheduledFor ? <Two first={<Dotted tone="orange">{cairoTime(o.scheduledFor)}</Dotted>} second={cairoDate(o.scheduledFor)} /> : <Dotted tone="ok">الآن</Dotted>),
    },
    { key: 'delivery', label: 'التوصيل', value: deliveryText, render: (o) => <Dotted tone={deliveryText(o) === 'التطبيق' ? 'orange' : 'ink'}>{deliveryText(o)}</Dotted> },
    { key: 'area', label: 'المنطقة', value: (o) => o.area, render: (o) => (o.area ? <span className="rounded-md bg-fuchsia-700 px-2 py-1 font-semibold text-white">{o.area}</span> : '—') },
    { key: 'placed', label: 'وقت الطلب', value: (o) => o.createdAt, render: (o) => <Two first={<span dir="ltr">{cairoDate(o.createdAt)}</span>} second={<span dir="ltr">{cairoTime(o.createdAt)}</span>} /> },
    { key: 'customer', label: 'العميل', value: (o) => o.customer.name, render: (o) => <PersonCell order={o} side="customer" onMore={() => on.person(o, 'customer')} /> },
    { key: 'store', label: 'المزود', value: (o) => o.store.name, render: (o) => <PersonCell order={o} side="store" onMore={() => on.person(o, 'store')} /> },
    { key: 'captain', label: 'الكابتن', value: captainOf, render: (o) => <CaptainCell order={o} text={captainOf(o)} /> },
    {
      key: 'handed',
      label: 'التسليم',
      value: (o) => o.deliveredAt ?? o.eta,
      render: (o) =>
        o.deliveredAt ? (
          <Two first="تم التسليم" second={<span dir="ltr">{cairoTime(o.deliveredAt)}</span>} />
        ) : (
          <Two first="لم يتم التسليم" second={o.eta ? <span className={o.late ? 'font-semibold text-tw-danger' : ''}>{`متوقع ${cairoTime(o.eta)}`}</span> : null} />
        ),
    },
    { key: 'items', label: 'المنتجات', kind: 'money', value: (o) => o.itemsTotal },
    { key: 'total', label: 'الإجمالي', kind: 'money', value: (o) => o.total, render: (o) => <span className="text-sm font-bold">{formatMoney(o.total)}</span> },
    {
      key: 'pay',
      label: 'الدفع',
      value: payText,
      render: (o) => (cashDue(o) === 0 ? <span className="rounded-full bg-green-700 px-2 py-1 font-semibold text-white">{payText(o)}</span> : payText(o)),
    },
    ...optional.filter((c) => c !== false),
  ];
}

const payText = (o: AdminOrder) => (cashDue(o) === 0 ? 'مدفوع بالكامل' : 'الدفع عند الاستلام');

function RowActions({ order: o, on }: { order: AdminOrder; on: Actions }) {
  return (
    <div className="flex items-center justify-center">
      {on.edit && isLive(o) ? (
        <IconButton small label={`تعديل الطلب #${o.code}`} onClick={() => on.edit?.(o)}>
          <Pencil className="size-4" aria-hidden />
        </IconButton>
      ) : null}
      {on.assign && canAssign(o) ? (
        <IconButton small label={`تعيين كابتن للطلب #${o.code}`} onClick={() => on.assign?.(o)}>
          <Bike className="size-4" aria-hidden />
        </IconButton>
      ) : null}
      {on.status ? (
        <IconButton small label={`تغيير حالة الطلب #${o.code}`} onClick={() => on.status?.(o)}>
          <Shuffle className="size-4" aria-hidden />
        </IconButton>
      ) : null}
      {on.chat && needsCaptain(o) ? (
        <IconButton small label={`محادثة المندوب والعميل للطلب #${o.code}`} onClick={() => on.chat?.(o)}>
          <MessagesSquare className="size-4" aria-hidden />
        </IconButton>
      ) : null}
      <IconButton small label={`فاتورة الطلب #${o.code}`} onClick={() => on.receipt(o)}>
        <ReceiptText className="size-4" aria-hidden />
      </IconButton>
      {on.cancel && canAdminCancel(o.status) ? (
        <IconButton small label={`إلغاء الطلب #${o.code}`} onClick={() => on.cancel?.(o)}>
          <Ban className="size-4" aria-hidden />
        </IconButton>
      ) : null}
    </div>
  );
}

const PARTY_OPTIONS = [{ value: '' as const, label: 'اختار' }, ...CANCEL_PARTIES.map((p) => ({ value: p, label: CANCEL_PARTY_LABELS[p] }))];

/**
 * D1 إلغاء الطلب: who is responsible, a reason and a note. The wallet money, points and code go back
 * to the customer; the customer, the store and its delivery man are told.
 */
function CancelOrder({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const cancel = useCancelOrder();
  const [party, setParty] = useState<CancelParty | ''>('');
  const [why, setWhy] = useState<ReasonValue>(NO_REASON);
  const ready = party !== '' && reasonReady(ADMIN_CANCEL_REASONS, why);
  const send = () => {
    if (!ready || why.reason === '') return;
    const note = why.note.trim();
    cancel.mutate(
      { orderId: order.id, party, reason: why.reason as (typeof ADMIN_CANCEL_REASONS)[number], ...(note ? { note } : {}) },
      { onSuccess: onClose },
    );
  };
  return (
    <Dialog title={`إلغاء الطلب #${order.code}`} onClose={onClose}>
      <p className="text-sm text-tw-ink-2">فلوس المحفظة والنقاط والكوبون بترجع للعميل، وبيوصل إشعار للعميل والمتجر والكابتن.</p>
      <SelectField<CancelParty | ''> label="المسؤول عن الإلغاء" value={party} options={PARTY_OPTIONS} onChange={setParty} />
      <CancelReasonFields reasons={ADMIN_CANCEL_REASONS} value={why} onChange={setWhy} />
      {cancel.isError ? <ErrorLine>{errorMessage(cancel.error)}</ErrorLine> : null}
      <div className="flex items-center gap-3">
        <Button tone="danger" disabled={!ready} loading={cancel.isPending} onClick={send} className="flex-1">
          إلغاء الطلب
        </Button>
        <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
          رجوع
        </button>
      </div>
    </Dialog>
  );
}

/** The 🛵: pick a delivery man, those working now first. It may replace the one who has it. */
function AssignDriver({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const drivers = useAssignableDrivers(order.id);
  const assign = useAssignDriver();
  const [picked, setPicked] = useState<number | null>(order.driver?.id ?? null);
  const list = drivers.data ?? [];
  return (
    <Dialog title={`تعيين كابتن للطلب #${order.code}`} onClose={onClose}>
      <p className="text-xs text-tw-ink-2">المندوبين اللي في نوبة شغل دلوقتي، الأقرب للمتجر الأول. هيوصله إشعار بجرس.</p>
      <div role="radiogroup" aria-label="المندوبين" className="flex max-h-72 flex-col gap-1 overflow-y-auto">
        {drivers.isError ? <ErrorLine>{errorMessage(drivers.error)}</ErrorLine> : null}
        {drivers.data && list.length === 0 ? <p className="text-sm text-tw-ink-2">مفيش مندوبين في نوبة شغل دلوقتي</p> : null}
        {list.map((d) => (
          <label key={d.id} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${picked === d.id ? 'bg-tw-50' : ''}`}>
            <input type="radio" name="driver" checked={picked === d.id} onChange={() => setPicked(d.id)} className="accent-tw" />
            <span className="flex-1 font-semibold">{d.name}</span>
            <span className="text-xs text-tw-ink-2">{`${d.km === null ? 'مكانه مش معروف' : `${d.km} كم من المتجر`} · ${d.load} طلب معاه`}</span>
          </label>
        ))}
      </div>
      {assign.isError ? <ErrorLine>{errorMessage(assign.error)}</ErrorLine> : null}
      <DialogActions
        ready={picked !== null && picked !== order.driver?.id}
        busy={assign.isPending}
        onClose={onClose}
        onSave={() => picked !== null && assign.mutate({ orderId: order.id, driverId: picked }, { onSuccess: onClose })}
      />
    </Dialog>
  );
}

/** What each step of a status change does, so the admin sees it before saving (C2). */
const STEP_WARNINGS: Record<StatusStep, string> = {
  undeliver: 'هيترجع من العميل النقاط اللي أخدها من الطلب، ومن صاحب الدعوة مكافأته لو ده أول طلب، وباقي الفلوس اللي المندوب ضافه لمحفظته لو فيه.',
  restart: 'هيتخصم تاني من العميل رصيد المحفظة والنقاط والكوبون اللي كان استخدمها.',
  stop: 'هيرجع للعميل رصيد المحفظة والنقاط والكوبون، ويتبلّغ المتجر والمندوب.',
  deliver: 'العميل هياخد نقاط الطلب، وصاحب الدعوة مكافأته لو ده أول طلب.',
};

/**
 * C2 تغيير الحالة: any status, with a note. What it does to the money shows first; a step that cannot
 * be undone is refused with its reason, and nothing changes.
 */
function OrderStatusDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const move = useOrderStatus();
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [note, setNote] = useState('');
  const steps = status ? (statusJump(order.status, status) ?? []) : [];
  const spent = move.error instanceof ApiRequestError && move.error.code === 'CASH_EXTRA_SPENT';
  const save = (force: boolean) => status !== '' && move.mutate({ orderId: order.id, status, note: note.trim() || undefined, ...(force ? { force: true } : {}) }, { onSuccess: onClose });
  return (
    <Dialog title={`تغيير حالة الطلب #${order.code}`} onClose={onClose}>
      <p className="text-sm">{`الحالة دلوقتي: ${orderStatusLabel(order.status)}`}</p>
      <SelectField
        label="الحالة الجديدة"
        value={status}
        options={[{ value: '' as const, label: 'اختار' }, ...ORDER_STATUSES.filter((s) => s !== order.status).map((s) => ({ value: s, label: orderStatusLabel(s) }))]}
        onChange={(v) => {
          setStatus(v);
          move.reset();
        }}
      />
      {steps.map((s) => (
        <p key={s} className="text-sm text-tw-danger">
          {STEP_WARNINGS[s]}
        </p>
      ))}
      <TextField label="ملاحظة" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      {spent ? (
        // The customer spent the change the driver added (owner, 2026-12-20): the admin decides, on his responsibility.
        <div role="alert" className="flex flex-col gap-2 rounded-xl bg-tw-danger/10 p-3 text-sm text-tw-danger">
          <p className="font-semibold">العميل صرف باقي الطلب اللي المندوب ضافه لمحفظته، أو جزء منه.</p>
          <p>لو كمّلت، هيتشال من المحفظة اللي فيها بس (لحد صفر)، والباقي يضيع. المندوب هيترجعله حسابه كامل.</p>
          <Button tone="danger" loading={move.isPending} onClick={() => save(true)}>
            كمّل على مسؤوليتي
          </Button>
        </div>
      ) : move.isError ? (
        <ErrorLine>{errorMessage(move.error)}</ErrorLine>
      ) : null}
      <DialogActions ready={status !== ''} busy={move.isPending} onClose={onClose} onSave={() => save(false)} />
    </Dialog>
  );
}
