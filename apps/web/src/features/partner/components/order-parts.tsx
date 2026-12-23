'use client';

import { type OrderLine, STORE_REJECT_REASONS } from '@tawsela/shared';
import { useState } from 'react';
import { CancelReasonFields, NO_REASON, reasonReady, type ReasonValue } from '@/components/CancelReasonFields';
import { mediaUrl } from '@/core/api/client';
import type { PartnerRejectWhy } from '../api/partner';

/** The parts the orders page, the new-order popup and the printed sheet share. */

export const CAIRO = 'Africa/Cairo';

/** The delivery or pickup time: the slot the customer chose, or "الآن". */
export const when = (scheduledFor: string | null) =>
  scheduledFor ? new Date(scheduledFor).toLocaleTimeString('en-US', { timeZone: CAIRO, hour: 'numeric', minute: '2-digit' }) : 'الآن';

export function LineImage({ line }: { line: OrderLine }) {
  return (
    <div className="size-12 shrink-0 overflow-hidden rounded-full bg-tw-input">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {line.image ? <img src={mediaUrl(line.image)} alt="" className="size-full object-cover" /> : null}
    </div>
  );
}

/** The chosen options and "بدون: بصل", then the customer's note on the item (L2 #6). */
export function LineChoices({ line }: { line: OrderLine }) {
  const parts = [...line.options, ...(line.removedIngredients.length ? [`بدون: ${line.removedIngredients.join('، ')}`] : [])];
  return (
    <>
      {parts.length ? <p className="text-xs text-tw-ink-2">{parts.join(' · ')}</p> : null}
      {line.note ? <p className="text-xs font-semibold text-tw">ملاحظة: {line.note}</p> : null}
    </>
  );
}

/**
 * قبول and رفض. "رفض" first asks why, from the store's list (D1); "رجوع" goes back without sending.
 * Without `onAccept`, only رفض (a priced request waiting for the customer).
 */
export function AcceptOrReject({ busy, acceptReady = true, onAccept, onReject }: { busy: boolean; acceptReady?: boolean; onAccept?: () => void; onReject: (why: PartnerRejectWhy) => void }) {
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
