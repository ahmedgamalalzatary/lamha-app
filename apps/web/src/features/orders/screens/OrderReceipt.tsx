'use client';

import { type AdminOrder, cashDue, cashExtra, formatMoney, type OrderLine, sendWhatLabel } from '@tawsela/shared';
import { Printer } from 'lucide-react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button, Dialog, LoadState } from '@/components/ui';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useOrderReceipt } from '../api/orders';
import { cairoDate, cairoTime } from '../order-text';

/**
 * الفاتورة: the order's receipt as Tawsilty prints it, both logos on top, the items with their choices,
 * the bill and how it is paid. Both are read when it opens: the table's order may be older. طباعة prints the sheet alone (globals.css hides the page around it).
 */
export function OrderReceiptDialog({ order, onClose }: { order: Pick<AdminOrder, 'id' | 'code'>; onClose: () => void }) {
  const receipt = useOrderReceipt(order.id);
  return (
    <Dialog title={`فاتورة الطلب #${order.code}`} onClose={onClose}>
      {receipt.isPending || receipt.isError ? (
        <LoadState error={receipt.isError ? errorMessage(receipt.error) : undefined} onRetry={() => void receipt.refetch()} />
      ) : (
        <>
          <div className="border border-tw-line p-4">
            <Receipt {...receipt.data} />
          </div>
          {createPortal(
            <div className="print-sheet" aria-hidden>
              <Receipt {...receipt.data} />
            </div>,
            document.body,
          )}
          <div className="flex items-center gap-3">
            <Button onClick={() => window.print()} className="flex-1">
              <Printer className="size-4" aria-hidden />
              طباعة
            </Button>
            <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
              رجوع
            </button>
          </div>
        </>
      )}
    </Dialog>
  );
}

const CELL = 'border-b border-black py-2.5';

function Receipt({ order: o, lines }: { order: AdminOrder; lines: OrderLine[] }) {
  const due = cashDue(o);
  const paidAhead = o.walletPaid + o.pointsPaid > 0 || o.tip > 0;
  // A pharmacy request or "ابعت أي حاجة" has no items: the one job it is.
  const job = o.request ? 'طلب من الصيدلية' : o.send ? `ابعت أي حاجة: ${sendWhatLabel(o.send.what)}` : null;
  return (
    <div className="mx-auto flex w-full max-w-96 flex-col text-sm text-black">
      <div className="flex items-start justify-between">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="وصّل" className="h-20 w-20 object-contain" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {o.store.logo ? <img src={mediaUrl(o.store.logo)} alt={o.store.name} className="h-20 w-20 object-contain" /> : null}
      </div>
      <p className="py-3 text-center text-base font-bold">{[o.store.name, o.store.area].filter(Boolean).join('، ')}</p>
      <div className="flex flex-col gap-2 border-b border-black pb-3 font-semibold">
        <p>
          رقم الطلب : <span dir="ltr">{o.code}</span>
        </p>
        <p>العميل : {o.customer.name}</p>
        <p>
          رقم العميل : <span dir="ltr">{o.customer.phone}</span>
        </p>
      </div>
      <table className="w-full">
        <thead>
          <tr>
            <th className={`${CELL} text-start font-bold`}>اسم الصنف</th>
            <th className={`${CELL} px-2 text-center font-bold`}>الكمية</th>
            <th className={`${CELL} text-end font-bold`}>المبلغ</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.id} className="break-inside-avoid align-top">
              <td className={CELL}>
                <p className="font-semibold">{l.name}</p>
                {l.options.length ? (
                  <p>
                    <span className="text-tw-ok">الاختيارات : </span>
                    {l.options.join('، ')}
                  </p>
                ) : null}
                {l.removedIngredients.length ? <p>بدون : {l.removedIngredients.join('، ')}</p> : null}
                {l.note ? <p>ملاحظة : {l.note}</p> : null}
              </td>
              <td className={`${CELL} px-2 text-center`}>{l.quantity}</td>
              <td className={`${CELL} text-end whitespace-nowrap`}>{formatMoney(l.unitPrice * l.quantity)}</td>
            </tr>
          ))}
          {job ? (
            <tr>
              <td className={`${CELL} font-semibold`}>{job}</td>
              <td className={`${CELL} px-2 text-center`}>1</td>
              <td className={`${CELL} text-end whitespace-nowrap`}>{o.itemsTotal > 0 ? formatMoney(o.itemsTotal) : '—'}</td>
            </tr>
          ) : null}
        </tbody>
      </table>
      <div className="flex flex-col gap-2 border-b border-black py-3">
        <Sum label="المجموع">{formatMoney(o.itemsTotal)}</Sum>
        {o.mode === 'delivery' ? <Sum label="التوصيل">{o.deliveryFee > 0 ? formatMoney(o.deliveryFee) : 'مجاني'}</Sum> : null}
        {o.serviceFee > 0 ? <Sum label="رسوم الخدمة">{formatMoney(o.serviceFee)}</Sum> : null}
        <Sum label="رسوم طريقة الدفع">مجاني</Sum>
        {o.couponDiscount > 0 ? <Sum label="خصم الكوبون">-{formatMoney(o.couponDiscount)}</Sum> : null}
        {o.adminDiscount > 0 ? <Sum label="خصم">-{formatMoney(o.adminDiscount)}</Sum> : null}
      </div>
      <div className="flex flex-col gap-2 border-b border-black py-3">
        <Sum label="الإجمالي" strong>
          {formatMoney(o.total)}
        </Sum>
        {o.walletPaid > 0 ? <Sum label="المدفوع من المحفظة">-{formatMoney(o.walletPaid)}</Sum> : null}
        {o.pointsPaid > 0 ? <Sum label="المدفوع بالنقاط">-{formatMoney(o.pointsPaid)}</Sum> : null}
        {o.tip > 0 ? <Sum label="إكرامية الطيار">{formatMoney(o.tip)}</Sum> : null}
        {paidAhead ? (
          <Sum label="المطلوب من العميل" strong>
            {formatMoney(due)}
          </Sum>
        ) : null}
        {o.cashCollected !== null ? (
          <>
            <Sum label="المندوب استلم">{formatMoney(o.cashCollected)}</Sum>
            <Sum label="الباقي لمحفظة العميل">{formatMoney(cashExtra(o.cashCollected, due))}</Sum>
          </>
        ) : null}
      </div>
      <div className="flex justify-between py-2">
        <span dir="ltr">{cairoTime(o.createdAt)}</span>
        <span dir="ltr">{cairoDate(o.createdAt)}</span>
      </div>
      <p className="border border-black px-3 py-1.5 font-semibold">{due === 0 ? 'مدفوع بالكامل' : 'الدفع عند الاستلام'}</p>
    </div>
  );
}

function Sum({ label, strong, children }: { label: string; strong?: boolean; children: ReactNode }) {
  return (
    <div className={`flex justify-between gap-4 ${strong ? 'font-bold' : ''}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap">{children}</span>
    </div>
  );
}
