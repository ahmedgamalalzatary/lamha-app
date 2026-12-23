'use client';

import { type OrderRequest, type PharmacyRequestKind, prescriptionCheckNeeded } from '@tawsela/shared';
import { mediaUrl } from '@/core/api/client';

export const KIND = { prescription: 'روشتة طبية', product: 'صورة المنتج' } as const;

/**
 * A pharmacy request (contract §8.11): which card it came from, its photo (opens full size in a new
 * tab) and the customer's text. [Derived] Tawsilty's store side of a request is not captured.
 */
export function RequestBlock({ request }: { request: OrderRequest }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="font-bold text-tw">{KIND[request.kind]}</p>
      {request.image ? (
        <a href={mediaUrl(request.image)} target="_blank" rel="noreferrer" aria-label="فتح الصورة" className="block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(request.image)} alt="صورة الطلب" className="max-h-80 w-full rounded-xl bg-tw-input object-contain" />
        </a>
      ) : null}
      {request.text ? (
        <div className="rounded-xl bg-tw-input p-3">
          <p className="font-semibold">اكتب طلبك</p>
          <p className="whitespace-pre-wrap">{request.text}</p>
        </div>
      ) : null}
      {request.priced ? null : <p className="text-sm text-tw-danger">العميل هيوصله السعر ويوافق عليه خلال 30 دقيقة قبل التجهيز</p>}
    </div>
  );
}

/** "سعر الطلب": the medicine price, without the delivery, set before قبول. */
export function PriceInput({
  value,
  onChange,
  kind,
  checked,
  onChecked,
}: {
  value: string;
  onChange: (text: string) => void;
  kind: PharmacyRequestKind;
  checked: boolean;
  onChecked: (on: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="font-bold">سعر الطلب</span>
        <input
          inputMode="decimal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="مثال: 120"
          className="h-11 rounded-md border border-tw-line px-3"
        />
        <span className="text-xs text-tw-ink-2">سعر الأدوية بدون التوصيل، يصل للعميل مع القبول ويوافق عليه</span>
      </label>
      {/* S8 f: a prescription is priced only once the pharmacy confirms it checked it. */}
      {kind === 'prescription' ? (
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={checked} onChange={(e) => onChecked(e.target.checked)} className="size-4 accent-tw" />
          راجعت الروشتة: سليمة وتخص الأدوية اللي بسعّرها
        </label>
      ) : null}
    </div>
  );
}

/** قبول of a request is ready with a valid price, and for a prescription the pharmacy's check (S8 f). */
export const priceReady = (price: number | null, kind: PharmacyRequestKind, checked: boolean) => price !== null && !prescriptionCheckNeeded(kind, checked);
