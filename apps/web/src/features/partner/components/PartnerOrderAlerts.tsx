'use client';

import { formatMoney, type PartnerAction, type PartnerOrder, parseRequestPrice } from '@tawsela/shared';
import { useEffect, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Dialog, ErrorLine } from '@/components/ui';
import { type PartnerRejectWhy, usePartnerOrder, usePartnerOrders, usePartnerStep } from '../api/partner';
import { usePartnerLive } from '../hooks/live';
import { useNewOrderRing } from '../hooks/ring';
import { markPrinted, printOrder, useAutoPrint, usePrintSheet } from '../print';
import { nextToPrint } from '../print-logic';
import { waitingCount } from '../ring-logic';
import { AcceptOrReject, LineChoices, LineImage } from './order-parts';
import { PartnerPrintHost } from './PartnerPrintSheet';
import { PriceInput, priceReady, RequestBlock } from './RequestBlock';

/**
 * Around every /partner page (owner, 2026-12-23, as on the partner app): the live orders, the new-order
 * popup, the ring until each new order is answered, and the printing (the طباعة button's sheet and
 * طباعة الطلبات تلقائيًا).
 */
export function PartnerOrderAlerts() {
  usePartnerLive();
  const pending = usePartnerOrders('pending_review');
  useNewOrderRing(waitingCount(pending.data));
  usePrintNewOrders(pending.data);
  return (
    <>
      <NewOrderPopup waiting={pending.data} />
      <PartnerPrintHost />
    </>
  );
}

/** طباعة الطلبات تلقائيًا: each new order's sheet once, the oldest first, before any answer. */
function usePrintNewOrders(waiting: PartnerOrder[] | undefined): void {
  const { on, printed } = useAutoPrint();
  const busy = usePrintSheet() !== null;
  const next = on && !busy ? nextToPrint(waiting, printed) : undefined;
  const order = usePartnerOrder(next).data;

  useEffect(() => {
    if (next === undefined || order?.id !== next) return;
    markPrinted(next);
    printOrder(order);
  }, [next, order]);
}

/**
 * The popup as soon as an order arrives, on any partner page: the oldest new order not yet answered.
 * Closing it without an answer leaves the order in قيد المراجعة, still ringing; the next arrival opens it again.
 */
function NewOrderPopup({ waiting }: { waiting: PartnerOrder[] | undefined }) {
  const [dismissed, setDismissed] = useState<ReadonlySet<number>>(new Set());
  const next = waiting?.findLast((o) => !dismissed.has(o.id));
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
    <Dialog title={`طلب رقم # ${o.code}`} onClose={() => setDismissed((s) => new Set(s).add(o.id))}>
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
