'use client';

import {
  cashDue,
  formatMoney,
  type OrderLine,
  type OrderStatus,
  orderStatusLabel,
  type PartnerAction,
  type PartnerOrderDetails,
  parseRequestPrice,
  STORE_REJECT_REASONS,
} from '@tawsela/shared';
import { CalendarDays, ClipboardList, MapPin, NotebookText, Phone, Printer } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { CancelReasonFields, NO_REASON, reasonReady, type ReasonValue } from '@/components/CancelReasonFields';
import { DataTable } from '@/components/DataTable';
import { Button, Dialog, EmptyState, ErrorLine, LoadState, Pill } from '@/components/ui';
import { ORDER_TABS } from '../../orders/screens/OrdersPage';
import { type PartnerRejectWhy, usePartnerOrder, usePartnerOrders, usePartnerStep } from '../api/partner';
import { usePartnerLive } from '../hooks/live';
import { useNewOrderRing } from '../hooks/ring';
import { unseenCount } from '../ring-logic';
import { SoundControl } from '@/features/alerts/components/SoundControl';
import { PriceInput, priceReady, RequestBlock } from '../components/RequestBlock';

const CAIRO = 'Africa/Cairo';

/** "منذ 1 دقيقة", as on the partner app's order cards. */
function ago(iso: string): string {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (minutes < 60) return `منذ ${minutes} دقيقة`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `منذ ${hours} ساعة` : new Date(iso).toLocaleDateString('en-US', { timeZone: CAIRO });
}

const when = (scheduledFor: string | null) =>
  scheduledFor ? new Date(scheduledFor).toLocaleTimeString('en-US', { timeZone: CAIRO, hour: 'numeric', minute: '2-digit' }) : 'الآن';

/**
 * /partner/orders (contract §9, §11.1): the store's orders by status in the admin table's look, live.
 * A new order opens the partner app's popup (partner/partner-home-new-orders-accept-reject-popup.png);
 * التفاصيل opens the details (partner-order-details-*.png) with the next step and the print button.
 * [Open] Tawsilty's partner web pages are not captured; the connection line is ours.
 */
export function PartnerOrdersPage() {
  const connected = usePartnerLive();
  const [tab, setTab] = useState<OrderStatus>('pending_review');
  const [open, setOpen] = useState<number>();
  const orders = usePartnerOrders(tab);
  // A3: new orders ring until answered or seen (their popup closed or their details opened).
  const pending = usePartnerOrders('pending_review');
  const [seen, setSeen] = useState<ReadonlySet<number>>(new Set());
  const see = (id: number) => setSeen((s) => (s.has(id) ? s : new Set(s).add(id)));
  useNewOrderRing(unseenCount(pending.data, seen));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">الطلبات</h1>
        <div className="flex items-center gap-3">
          <SoundControl />
          <span className={`text-sm font-semibold ${connected ? 'text-tw-ok' : 'text-tw-ink-2'}`}>{connected ? 'متصل' : 'غير متصل'}</span>
        </div>
      </div>
      <div role="tablist" className="flex flex-wrap gap-6 border-b border-tw-line">
        {ORDER_TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${tab === t ? 'border-tw text-tw' : 'border-transparent text-tw-ink-2 hover:text-tw'}`}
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
          rows={orders.data}
          rowKey={(o) => o.id}
          // The red bar beside an order with the customer's notes.
          rowClassName={(o) => (o.note.trim() ? '[&>td:first-child]:border-s-4 [&>td:first-child]:border-s-tw-danger' : '')}
          columns={[
            {
              key: 'code',
              label: 'الكود',
              value: (o) => o.code,
              render: (o) => (
                <span className="font-semibold" dir="ltr">
                  #{o.code}
                </span>
              ),
            },
            ...(orders.data.some((o) => o.note.trim())
              ? [{ key: 'note', label: 'ملاحظات العميل', wrap: true, value: (o: (typeof orders.data)[number]) => o.note.trim() || null, render: (o: (typeof orders.data)[number]) => (o.note.trim() ? <span className="text-tw-danger">{o.note.trim()}</span> : '—') }]
              : []),
            { key: 'time', label: 'الوقت', value: (o) => o.createdAt, render: (o) => ago(o.createdAt) },
            { key: 'count', label: 'المنتجات', kind: 'number', value: (o) => o.count },
            { key: 'total', label: 'الإجمالي', kind: 'money', value: (o) => o.total, render: (o) => formatMoney(o.total) },
            { key: 'pay', label: 'طريقة الدفع', render: () => 'الدفع عند الاستلام' },
            {
              key: 'actions',
              label: 'العمليات',
              render: (o) => (
                <Button
                  tone="soft"
                  className="h-9 px-4"
                  onClick={() => {
                    see(o.id);
                    setOpen(o.id);
                  }}
                >
                  التفاصيل
                </Button>
              ),
            },
          ]}
        />
      )}

      <NewOrderPopup dismissed={seen} onDismiss={see} />
      {open !== undefined ? <OrderDetailsDialog id={open} onClose={() => setOpen(undefined)} /> : null}
    </div>
  );
}

/**
 * The popup over the list as soon as an order arrives: the oldest new order not yet answered. Closing
 * it without an answer leaves the order in قيد المراجعة; the next arrival opens the popup again.
 */
function NewOrderPopup({ dismissed, onDismiss }: { dismissed: ReadonlySet<number>; onDismiss: (id: number) => void }) {
  const pending = usePartnerOrders('pending_review');
  const next = pending.data?.findLast((o) => !dismissed.has(o.id));
  const order = usePartnerOrder(next?.id);
  const step = usePartnerStep();
  const [typed, setTyped] = useState<{ id: number; text: string; checked: boolean }>({ id: 0, text: '', checked: false });
  if (!next || !order.data) return null;
  const o = order.data;
  const mine = typed.id === o.id ? typed : { id: o.id, text: '', checked: false };
  const needsPrice = o.request !== null && !o.request.priced;
  const price = needsPrice ? parseRequestPrice(mine.text) : null;
  const ready = !needsPrice || priceReady(price, o.request!.kind, mine.checked);
  const answer = (action: PartnerAction, why?: PartnerRejectWhy) =>
    step.mutate(
      { id: o.id, action, price: action === 'accept' && price !== null ? price : undefined, prescriptionChecked: action === 'accept' && mine.checked ? true : undefined, why },
      { onSuccess: () => step.reset() },
    );
  return (
    <Dialog title={`طلب رقم # ${o.code}`} onClose={() => onDismiss(o.id)}>
      <p className="font-medium">هل تريد قبول أو رفض الطلب ?</p>
      {o.note.trim() ? (
        <div>
          <p className="font-bold">ملاحظات العميل</p>
          <p className="font-semibold text-tw-danger">{o.note}</p>
        </div>
      ) : null}
      {o.request ? <RequestBlock request={o.request} /> : <p className="font-bold text-tw">المنتجات {o.lines.length}</p>}
      {needsPrice ? (
        <PriceInput
          value={mine.text}
          onChange={(text) => setTyped({ ...mine, text })}
          kind={o.request!.kind}
          checked={mine.checked}
          onChecked={(checked) => setTyped({ ...mine, checked })}
        />
      ) : null}
      <ul className="flex flex-col gap-3">
        {o.lines.map((line, i) => (
          <li key={i} className="flex items-center gap-3">
            <LineImage line={line} />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{line.name}</p>
              <LineChoices line={line} />
              <p className="font-semibold text-tw">{formatMoney(line.unitPrice)}</p>
            </div>
            <span className="rounded-full border border-tw-ink-2 px-3 py-1 text-sm font-semibold text-tw">{line.quantity} عناصر</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between rounded-xl bg-tw-input px-4 py-3 text-sm">
        <span>طريقة الدفع</span>
        <span className="font-semibold">الدفع عند الاستلام</span>
        <span className="font-bold">{formatMoney(o.total)}</span>
      </div>
      {step.error ? <ErrorLine>{errorMessage(step.error)}</ErrorLine> : null}
      <AcceptOrReject key={o.id} busy={step.isPending} acceptReady={ready} onAccept={() => answer('accept')} onReject={(why) => answer('reject', why)} />
    </Dialog>
  );
}

function LineImage({ line }: { line: OrderLine }) {
  return (
    <div className="size-12 shrink-0 overflow-hidden rounded-full bg-tw-input">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {line.image ? <img src={mediaUrl(line.image)} alt="" className="size-full object-cover" /> : null}
    </div>
  );
}

/** The chosen options and "بدون: بصل", then the customer's note on the item (L2 #6). */
function LineChoices({ line }: { line: OrderLine }) {
  const parts = [...line.options, ...(line.removedIngredients.length ? [`بدون: ${line.removedIngredients.join('، ')}`] : [])];
  return (
    <>
      {parts.length ? <p className="text-xs text-tw-ink-2">{parts.join(' · ')}</p> : null}
      {line.note ? <p className="text-xs font-semibold text-tw">ملاحظة: {line.note}</p> : null}
    </>
  );
}

function OrderDetailsDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const order = usePartnerOrder(id);
  const step = usePartnerStep();
  return (
    <Dialog title={order.data ? `الطلب # ${order.data.code}` : 'الطلب'} onClose={onClose}>
      {order.isPending || order.isError ? (
        <LoadState error={order.isError ? errorMessage(order.error) : undefined} onRetry={() => void order.refetch()} />
      ) : (
        <Details
        order={order.data}
        busy={step.isPending}
        onStep={(action, price, why, prescriptionChecked) => step.mutate({ id, action, price, why, prescriptionChecked })}
        error={step.error ? errorMessage(step.error) : undefined}
      />
      )}
    </Dialog>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="text-tw-ink-2">{label}</span>
      <span className="font-semibold">{children}</span>
    </div>
  );
}

/** The order details (partner/partner-order-details-preparing-receive-from-driver.png), and the store's next step. */
/**
 * قبول and رفض. "رفض" first asks why, from the store's list (D1); "رجوع" goes back without sending.
 * Without `onAccept`, only رفض (a priced request waiting for the customer).
 */
function AcceptOrReject({ busy, acceptReady = true, onAccept, onReject }: { busy: boolean; acceptReady?: boolean; onAccept?: () => void; onReject: (why: PartnerRejectWhy) => void }) {
  const [why, setWhy] = useState<ReasonValue | null>(null);
  if (why) {
    const ready = reasonReady(STORE_REJECT_REASONS, why);
    const note = why.note.trim();
    return (
      <div className="flex flex-col gap-3">
        <CancelReasonFields reasons={STORE_REJECT_REASONS} value={why} onChange={setWhy} />
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={busy || !ready}
            onClick={() => onReject({ reason: why.reason as PartnerRejectWhy['reason'], ...(note ? { note } : {}) })}
            className="h-12 rounded-md bg-tw-danger font-semibold text-white disabled:opacity-50"
          >
            رفض الطلب
          </button>
          <button type="button" disabled={busy} onClick={() => setWhy(null)} className="h-12 rounded-md font-semibold text-tw-ink-2">
            رجوع
          </button>
        </div>
      </div>
    );
  }
  const reject = (
    <button type="button" disabled={busy} onClick={() => setWhy(NO_REASON)} className="h-12 rounded-md bg-tw-danger font-semibold text-white disabled:opacity-50">
      رفض
    </button>
  );
  if (!onAccept) return reject;
  return (
    <div className="grid grid-cols-2 gap-3">
      <button type="button" disabled={busy || !acceptReady} onClick={onAccept} className="h-12 rounded-md bg-tw-ok font-semibold text-white disabled:opacity-50">
        قبول
      </button>
      {reject}
    </div>
  );
}

function Details({
  order: o,
  busy,
  onStep,
  error,
}: {
  order: PartnerOrderDetails;
  busy: boolean;
  onStep: (a: PartnerAction, price?: number, why?: PartnerRejectWhy, prescriptionChecked?: boolean) => void;
  error?: string;
}) {
  const [priceText, setPriceText] = useState('');
  // S8 f: the pharmacy's "راجعت الروشتة" before pricing a prescription.
  const [checked, setChecked] = useState(false);
  const needsPrice = o.status === 'pending_review' && o.request !== null && !o.request.priced;
  const price = needsPrice ? parseRequestPrice(priceText) : null;
  const ready = !needsPrice || priceReady(price, o.request!.kind, checked);
  const collects = o.mode === 'delivery' && o.deliveredBy === 'platform' && o.payoutOption !== 'nothing';
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1 text-sm text-tw-ink-2">
          <CalendarDays className="size-4 text-tw" aria-hidden />
          {new Date(o.createdAt).toLocaleDateString('en-US', { timeZone: CAIRO })}
        </span>
        <button type="button" aria-label="طباعة" onClick={() => window.print()} className="rounded-full p-2 text-tw hover:bg-tw-50">
          <Printer className="size-5" aria-hidden />
        </button>
      </div>
      <Pill tone={o.status === 'rejected' || o.status === 'cancelled' ? 'danger' : o.status === 'delivered' ? 'ok' : 'muted'}>{orderStatusLabel(o.status)}</Pill>
      <div className="flex items-center justify-between gap-3 border-b border-tw-line pb-3">
        <div>
          <p className="font-semibold">{o.customer.name}</p>
          <p className="text-sm" dir="ltr">
            {o.customer.phone}
          </p>
        </div>
        <a href={`tel:${o.customer.phone}`} className="flex items-center gap-1 rounded-full border border-tw-ok px-4 py-1.5 text-sm font-semibold text-tw-ok">
          <Phone className="size-4" aria-hidden />
          اتصال
        </a>
      </div>
      {o.mode === 'delivery' ? (
        <div className="flex items-start justify-between gap-3 border-b border-tw-line pb-3">
          <div>
            <p className="font-bold">التوصيل إلى</p>
            <p className="text-sm text-tw-ink-2">{o.addressText}</p>
          </div>
          <MapPin className="size-5 shrink-0 text-tw" aria-hidden />
        </div>
      ) : (
        <p className="border-b border-tw-line pb-3 font-bold">استلام من المحل</p>
      )}
      <Row label={o.mode === 'delivery' ? 'موعد التوصيل' : 'موعد الاستلام'}>{when(o.scheduledFor)}</Row>
      {o.note.trim() ? (
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-bold">ملاحظات العميل</p>
            <p className="font-semibold text-tw-danger">{o.note}</p>
          </div>
          <NotebookText className="size-5 shrink-0 text-tw" aria-hidden />
        </div>
      ) : null}
      {o.request ? (
        <div className="border-t border-tw-line pt-3">
          <RequestBlock request={o.request} />
        </div>
      ) : null}
      <div className={o.request ? 'hidden' : 'flex flex-col gap-2 border-t border-tw-line pt-3'}>
        <div className="flex items-center justify-between">
          <p className="font-bold">المنتجات</p>
          <span className="text-sm text-tw">{o.lines.length} منتج</span>
        </div>
        {o.lines.map((line, i) => (
          <div key={i} className="flex items-start justify-between gap-3 text-sm">
            <div>
              <p>{`${line.quantity} × ${line.name}`}</p>
              <LineChoices line={line} />
            </div>
            <span className="whitespace-nowrap text-tw-ink-2">{formatMoney(line.unitPrice * line.quantity)}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-tw-line pt-3">
        <Row label="الإجمالى">{formatMoney(o.itemsTotal)}</Row>
        <Row label="كلفة التوصيل">{formatMoney(o.deliveryFee)}</Row>
        <Row label="رسوم طريقة الدفع">{formatMoney(0)}</Row>
        {/* A discount shows in red (§9): here what the wallet paid; المجموع is what the customer still pays. */}
        {o.couponDiscount > 0 ? (
          <Row label="خصم الكوبون">
            <span className="text-tw-danger">-{formatMoney(o.couponDiscount)}</span>
          </Row>
        ) : null}
        {o.walletPaid - o.invitePaid > 0 ? (
          <Row label="المدفوع من المحفظة">
            <span className="text-tw-danger">-{formatMoney(o.walletPaid - o.invitePaid)}</span>
          </Row>
        ) : null}
        {o.invitePaid > 0 ? (
          <Row label="المدفوع من رصيد دعوة الأصدقاء">
            <span className="text-tw-danger">-{formatMoney(o.invitePaid)}</span>
          </Row>
        ) : null}
        {o.pointsPaid > 0 ? (
          <Row label="المدفوع بالنقاط">
            <span className="text-tw-danger">-{formatMoney(o.pointsPaid)}</span>
          </Row>
        ) : null}
      </div>
      <div className="flex flex-col gap-1.5 border-t border-tw-line pt-3">
        <Row label="المجموع">{formatMoney(cashDue(o))}</Row>
        <Row label="طريقة الدفع">{cashDue(o) === 0 ? 'مدفوع بالكامل' : 'الدفع عند الاستلام'}</Row>
      </div>
      {o.driver ? <Row label="معلومات المندوب">{o.driver.name}</Row> : null}
      {collects ? (
        <div className="flex items-center justify-between rounded-xl border border-tw-100 bg-tw-50 px-4 py-3 font-semibold text-tw">
          <span>استلم من المندوب</span>
          <span>{formatMoney(o.storeFromDriver)}</span>
        </div>
      ) : null}
      {error ? <ErrorLine>{error}</ErrorLine> : null}
      {needsPrice ? <PriceInput value={priceText} onChange={setPriceText} kind={o.request!.kind} checked={checked} onChecked={setChecked} /> : null}
      {o.status === 'pending_review' ? (
        <AcceptOrReject busy={busy} acceptReady={ready} onAccept={() => onStep('accept', price ?? undefined, undefined, checked || undefined)} onReject={(why) => onStep('reject', undefined, why)} />
      ) : o.status === 'awaiting_approval' ? (
        <>
          <p role="status" className="text-center font-semibold text-tw-ink-2">
            مستني موافقة العميل على السعر (30 دقيقة)
          </p>
          <AcceptOrReject busy={busy} onReject={(why) => onStep('reject', undefined, why)} />
        </>
      ) : o.status === 'preparing' ? (
        <>
          <p className="text-center text-sm text-tw-ink-2">يرجى إرسال تجهيز الطلب قبل ٥ دقائق من موعد الاستلام ليتسنى للكابتن استلامه في الوقت المحدد.</p>
          <Button loading={busy} onClick={() => onStep('ready')} className="h-12">
            تم التجهيز
          </Button>
        </>
      ) : o.status === 'ready' && o.mode === 'pickup' ? (
        <Button loading={busy} onClick={() => onStep('collected')} className="h-12">
          تم الاستلام
        </Button>
      ) : o.mode === 'delivery' && o.deliveredBy === 'store' && o.status === 'ready' ? (
        <Button loading={busy} onClick={() => onStep('out')} className="h-12">
          خارج للتوصيل
        </Button>
      ) : o.mode === 'delivery' && o.deliveredBy === 'store' && o.status === 'out_for_delivery' ? (
        <Button loading={busy} onClick={() => onStep('delivered')} className="h-12">
          تم التوصيل
        </Button>
      ) : null}
    </div>
  );
}
