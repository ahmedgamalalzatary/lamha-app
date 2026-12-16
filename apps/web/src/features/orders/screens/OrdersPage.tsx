'use client';

import {
  ADMIN_CANCEL_REASONS,
  type AdminOrder,
  CANCEL_PARTIES,
  CANCEL_PARTY_LABELS,
  type CancelParty,
  canAdminCancel,
  cancelReasonLabel,
  cashDue,
  type OrderStatus,
  orderStatusLabel,
  ORDER_STATUSES,
  type StatusStep,
  statusJump,
} from '@tawsela/shared';
import { Ban, Bike, ClipboardList, MessagesSquare, Pencil, Shuffle } from 'lucide-react';
import { CancelReasonFields, NO_REASON, reasonReady, type ReasonValue } from '@/components/CancelReasonFields';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { type Column, DataTable } from '@/components/DataTable';
import { Button, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, SelectField, TextField } from '@/components/ui';
import { useAssignDriver } from '@/features/drivers/api/drivers';
import { useCan } from '@/features/auth/permissions';
import { useAdminOrders, useAssignableDrivers, useCancelOrder, useOrderStatus } from '../api/orders';
import { OrderChatDialog } from './OrderChatDialog';
import { OrderEditDialog } from './OrderEditDialog';

/**
 * The tabs in Tawsilty's order: its capture shows the first three; the rest follow the order flow.
 * "بانتظار موافقة العميل" holds the priced pharmacy requests (L7 #19).
 */
export const ORDER_TABS: OrderStatus[] = ['pending_review', 'awaiting_approval', 'preparing', 'out_for_delivery', 'ready', 'delivered', 'rejected', 'cancelled'];

/**
 * الطلبات (contract §11, admin/admin-orders-list-sidebar-status-tabs-flags.png): status tabs with the
 * active one in orange, an orange header row, "#504578" codes with outlined flag pills and a red bar
 * beside a flagged row. [Open] The middle columns are hidden in the capture; these follow the demo.
 * 🛵 gives an accepted delivery to a delivery man (Phase 13); notifying waits for push (Phase 16).
 */
export function OrdersPage({ initialTab = 'pending_review', customerId, orderId }: { initialTab?: OrderStatus; customerId?: number; orderId?: number }) {
  const [tab, setTab] = useState<OrderStatus>(initialTab);
  // A2: the bell's link shows its one order, whatever its status, until a tab is picked.
  const [single, setSingle] = useState(orderId);
  const orders = useAdminOrders(single === undefined ? tab : undefined, customerId, single);
  const customerName = orders.data?.[0]?.customer.name;
  const [assigning, setAssigning] = useState<AdminOrder | null>(null);
  const [cancelling, setCancelling] = useState<AdminOrder | null>(null);
  const [chatting, setChatting] = useState<AdminOrder | null>(null);
  const [moving, setMoving] = useState<AdminOrder | null>(null);
  const [editing, setEditing] = useState<AdminOrder | null>(null);
  const can = useCan();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">الطلبات</h1>
      {customerId !== undefined ? (
        <p className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-semibold">{customerName ? `طلبات عميل واحد: ${customerName}` : 'طلبات عميل واحد'}</span>
          <Link href={`/orders?status=${tab}`} className="font-semibold text-tw-700 hover:underline">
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
      <div role="tablist" className="flex flex-wrap gap-6 border-b border-tw-line">
        {ORDER_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={single === undefined && tab === t}
            onClick={() => {
              setSingle(undefined);
              setTab(t);
            }}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${single === undefined && tab === t ? 'border-tw text-tw' : 'border-transparent text-tw-ink-2 hover:text-tw'}`}
          >
            {orderStatusLabel(t)}
          </button>
        ))}
      </div>

      {orders.isPending || orders.isError ? (
        <LoadState error={orders.isError ? errorMessage(orders.error) : undefined} onRetry={() => void orders.refetch()} />
      ) : orders.data.length === 0 ? (
        <EmptyState icon={ClipboardList} title="لا توجد طلبات" />
      ) : (
        <DataTable
          label="الطلبات"
          columns={orderColumns(orders.data, can('orders.assign') ? setAssigning : null, can('orders.cancel') ? setCancelling : null, can('orders.chat.read') ? setChatting : null, can('orders.status') ? setMoving : null, can('orders.update') ? setEditing : null)}
          rows={orders.data}
          rowKey={(o) => o.id}
          rowClassName={(o) => (flagsOf(o).length ? FLAGGED_ROW : '')}
        />
      )}
      {assigning ? <AssignDriver order={assigning} onClose={() => setAssigning(null)} /> : null}
      {cancelling ? <CancelOrder order={cancelling} onClose={() => setCancelling(null)} /> : null}
      {chatting ? <OrderChatDialog order={chatting} onClose={() => setChatting(null)} /> : null}
      {moving ? <OrderStatusDialog order={moving} onClose={() => setMoving(null)} /> : null}
      {editing ? <OrderEditDialog order={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

/** Needs one of the app's captains: a delivery the store does not bring itself. */
const needsCaptain = (o: AdminOrder) => o.mode === 'delivery' && o.deliveredBy === 'platform';
/** The admin may give it to one until it is delivered (C2: on its way too, a hand-over). */
const canAssign = (o: AdminOrder) => needsCaptain(o) && (o.status === 'preparing' || o.status === 'ready' || o.status === 'out_for_delivery');

/** C2: only a live order is edited; a delivered, cancelled or rejected one is over. */
const isLive = (o: AdminOrder) => o.status !== 'delivered' && o.status !== 'cancelled' && o.status !== 'rejected';

/** The red bar beside a flagged row. */
const FLAGGED_ROW = '[&>td:first-child]:border-s-4 [&>td:first-child]:border-s-tw-danger';

const flagsOf = (o: AdminOrder) => [...(o.hasDriver || !needsCaptain(o) ? [] : ['بدون كابتن']), ...(o.note.trim() ? ['ملاحظات'] : []), ...(o.late ? ['متأخر'] : [])];

/** وقت الوصول (C2) in Cairo, "—" for a pickup or an order that is over. */
const etaText = (o: AdminOrder) => (o.eta ? new Date(o.eta).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }) : null);

/** Why it stopped (D1): what "غير ذلك" was, or the reason. */
const stoppedWhy = (o: AdminOrder) => (o.cancel ? (o.cancel.reason === 'other' && o.cancel.note ? o.cancel.note : cancelReasonLabel(o.cancel.reason)) : null);
/** The admin's note under a listed reason (an "غير ذلك" note is the reason itself). */
const stopNote = (o: AdminOrder) => (o.cancel && o.cancel.reason !== 'other' && o.cancel.note ? o.cancel.note : null);
const captainOf = (o: AdminOrder) => (o.mode === 'pickup' ? 'استلام من المحل' : o.deliveredBy === 'store' ? 'توصيل المتجر' : (o.driver?.name ?? null));

/**
 * One fact per column. The note, the wallet and points parts and the cancel columns show only when
 * a row on the tab has them.
 */
/** onAssign / onCancel / onChat / onStatus / onEdit: null hides the action (A1: the admin lacks its permission). */
function orderColumns(
  rows: AdminOrder[],
  onAssign: ((o: AdminOrder) => void) | null,
  onCancel: ((o: AdminOrder) => void) | null,
  onChat: ((o: AdminOrder) => void) | null,
  onStatus: ((o: AdminOrder) => void) | null,
  onEdit: ((o: AdminOrder) => void) | null,
): Column<AdminOrder>[] {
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
        <div className="flex items-center gap-2">
          <span className="font-semibold" dir="ltr">
            #{o.code}
          </span>
          {flagsOf(o).map((f) => (
            <span key={f} className="rounded-full border border-tw-danger px-2 py-0.5 text-xs font-semibold text-tw-danger">
              {f}
            </span>
          ))}
        </div>
      ),
    },
    { key: 'store', label: 'المتجر', value: (o) => o.store.name },
    { key: 'customer', label: 'العميل', value: (o) => o.customer.name },
    { key: 'phone', label: 'الموبايل', value: (o) => o.customer.phone, render: (o) => <span dir="ltr">{o.customer.phone}</span> },
    { key: 'total', label: 'الإجمالي', kind: 'money', value: (o) => o.total },
    ...optional.filter((c) => c !== false),
    { key: 'pay', label: 'طريقة الدفع', value: (o) => (cashDue(o) === 0 ? 'مدفوع بالكامل' : 'الدفع عند الاستلام') },
    { key: 'captain', label: 'الكابتن', value: captainOf },
    {
      key: 'eta',
      label: 'وقت الوصول',
      value: etaText,
      render: (o) => (
        <span dir="ltr" className={o.late ? 'font-semibold text-tw-danger' : ''}>
          {etaText(o) ?? '—'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'العمليات',
      render: (o) => (
        <div className="-my-1 flex items-center gap-1">
          {onAssign && canAssign(o) ? (
            <IconButton label={`تعيين كابتن للطلب #${o.code}`} onClick={() => onAssign(o)}>
              <Bike className="size-4" aria-hidden />
            </IconButton>
          ) : null}
          {onEdit && isLive(o) ? (
            <IconButton label={`تعديل الطلب #${o.code}`} onClick={() => onEdit(o)}>
              <Pencil className="size-4" aria-hidden />
            </IconButton>
          ) : null}
          {onStatus ? (
            <IconButton label={`تغيير حالة الطلب #${o.code}`} onClick={() => onStatus(o)}>
              <Shuffle className="size-4" aria-hidden />
            </IconButton>
          ) : null}
          {onChat && needsCaptain(o) ? (
            <IconButton label={`محادثة المندوب والعميل للطلب #${o.code}`} onClick={() => onChat(o)}>
              <MessagesSquare className="size-4" aria-hidden />
            </IconButton>
          ) : null}
          {onCancel && canAdminCancel(o.status) ? (
            <IconButton label={`إلغاء الطلب #${o.code}`} onClick={() => onCancel(o)}>
              <Ban className="size-4" aria-hidden />
            </IconButton>
          ) : null}
        </div>
      ),
    },
  ];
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
  undeliver: 'هيترجع من العميل النقاط اللي أخدها من الطلب، ومن صاحب الدعوة مكافأته لو ده أول طلب.',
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
  return (
    <Dialog title={`تغيير حالة الطلب #${order.code}`} onClose={onClose}>
      <p className="text-sm">{`الحالة دلوقتي: ${orderStatusLabel(order.status)}`}</p>
      <SelectField
        label="الحالة الجديدة"
        value={status}
        options={[{ value: '' as const, label: 'اختار' }, ...ORDER_STATUSES.filter((s) => s !== order.status).map((s) => ({ value: s, label: orderStatusLabel(s) }))]}
        onChange={(v) => setStatus(v)}
      />
      {steps.map((s) => (
        <p key={s} className="text-sm text-tw-danger">
          {STEP_WARNINGS[s]}
        </p>
      ))}
      <TextField label="ملاحظة" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      {move.isError ? <ErrorLine>{errorMessage(move.error)}</ErrorLine> : null}
      <DialogActions
        ready={status !== ''}
        busy={move.isPending}
        onClose={onClose}
        onSave={() => status !== '' && move.mutate({ orderId: order.id, status, note: note.trim() || undefined }, { onSuccess: onClose })}
      />
    </Dialog>
  );
}
