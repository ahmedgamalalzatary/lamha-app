'use client';

import { cashDue, formatMoney, type PartnerOrderDetails } from '@tawsela/shared';
import { type ReactNode, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cairoDate, cairoTime } from '../../orders/order-text';
import { usePartnerStore } from '../api/partner';
import { printDone, usePrintSheet } from '../print';
import { when } from './order-parts';
import { KIND } from './RequestBlock';

/** When the browser never says its print window closed, the next order may print after this. */
const STUCK_MS = 60_000;

/**
 * The order on paper, alone (globals.css hides the page around a `.print-sheet`): put up by
 * printOrder (the طباعة button, or طباعة الطلبات تلقائيًا), it opens the browser's print window once the
 * store's name is in, and goes when that window closes.
 */
export function PartnerPrintHost() {
  const order = usePrintSheet();
  const store = usePartnerStore().data?.name;
  const ready = order !== null && store !== undefined;

  useEffect(() => {
    if (!ready) return;
    window.addEventListener('afterprint', printDone, { once: true });
    const stuck = setTimeout(printDone, STUCK_MS);
    window.print();
    return () => {
      window.removeEventListener('afterprint', printDone);
      clearTimeout(stuck);
    };
  }, [ready, order]);

  if (!ready) return null;
  return createPortal(
    <div className="print-sheet" aria-hidden>
      <OrderSheet order={order} store={store} />
    </div>,
    document.body,
  );
}

function Line({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'text-lg font-bold' : ''}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{children}</span>
    </div>
  );
}

const SECTION = 'border-t border-dashed border-black py-2';

/** What the kitchen makes, where it goes and what is paid: the same bill as the order's details and the app's sheet. */
function OrderSheet({ order: o, store }: { order: PartnerOrderDetails; store: string }) {
  const due = cashDue(o);
  const off = (label: string, n: number) =>
    n > 0 ? (
      <Line label={label}>
        -{formatMoney(n)}
      </Line>
    ) : null;
  return (
    <div className="mx-auto flex w-full max-w-96 flex-col text-[15px] leading-snug text-black">
      <p className="text-center text-xl font-bold">{store}</p>
      <p className="text-center text-2xl font-bold">الطلب # {o.code}</p>
      <p className="pb-2 text-center" dir="ltr">
        {cairoDate(o.createdAt)} {cairoTime(o.createdAt)}
      </p>
      <div className={SECTION}>
        <p className="font-bold">{o.customer.name}</p>
        <p dir="ltr" className="text-end">
          {o.customer.phone}
        </p>
        {o.mode === 'delivery' ? <p>التوصيل إلى: {o.addressText}</p> : <p className="font-bold">استلام من المحل</p>}
        <Line label={o.mode === 'delivery' ? 'موعد التوصيل' : 'موعد الاستلام'}>{when(o.scheduledFor)}</Line>
      </div>
      {o.note.trim() ? (
        <div className={SECTION}>
          <p className="border border-black p-1 font-bold">ملاحظات العميل: {o.note}</p>
        </div>
      ) : null}
      <div className={SECTION}>
        {o.request ? (
          <>
            <p className="font-bold">{KIND[o.request.kind]}</p>
            {o.request.text ? <p className="whitespace-pre-wrap">{o.request.text}</p> : null}
          </>
        ) : null}
        {o.lines.map((l, i) => {
          const choices = [...l.options, ...(l.removedIngredients.length ? [`بدون: ${l.removedIngredients.join('، ')}`] : [])];
          return (
            <div key={i} className="break-inside-avoid py-1">
              <Line label={`${l.quantity} × ${l.name}`}>{formatMoney(l.unitPrice * l.quantity)}</Line>
              {choices.length ? <p>{choices.join(' · ')}</p> : null}
              {l.note ? <p>ملاحظة: {l.note}</p> : null}
            </div>
          );
        })}
      </div>
      <div className={SECTION}>
        <Line label="الإجمالى">{formatMoney(o.itemsTotal)}</Line>
        {o.mode === 'delivery' ? <Line label="كلفة التوصيل">{formatMoney(o.deliveryFee)}</Line> : null}
        {off('خصم الكوبون', o.couponDiscount)}
        {off('المدفوع من المحفظة', o.walletPaid - o.invitePaid)}
        {off('المدفوع من رصيد دعوة الأصدقاء', o.invitePaid)}
        {off('المدفوع بالنقاط', o.pointsPaid)}
      </div>
      <div className={SECTION}>
        <Line label="المجموع" strong>
          {formatMoney(due)}
        </Line>
        <p>{due === 0 ? 'مدفوع بالكامل' : 'الدفع عند الاستلام'}</p>
      </div>
    </div>
  );
}
