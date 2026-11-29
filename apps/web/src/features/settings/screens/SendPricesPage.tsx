'use client';

import { type AdminSendPrices, formatMoney, SEND_PRICE_MAX, SEND_SIZES, sendPriceFor, sendSizeExtra, sendSizeLabel } from '@tawsela/shared';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine, LoadState } from '@/components/ui';
import { useSaveSendPrice, useSendPrices } from '../api/settings';

const price = (v: string) => v.trim() === '' || (/^\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) <= SEND_PRICE_MAX);

/**
 * الإعدادات › أسعار ابعت أي حاجة (L7 #18) [Open: name and layout ours]: one price per pair of
 * switched-on zones, the same both ways, and the price inside each zone. An empty price takes the pair
 * off, and the form cannot send between those zones. The size extras are fixed (owner, 2026-11-28).
 */
export function SendPricesPage() {
  const table = useSendPrices();
  if (table.isPending || table.isError) {
    return <LoadState error={table.isError ? errorMessage(table.error) : undefined} onRetry={() => void table.refetch()} />;
  }
  const on = table.data.zones.filter((z) => z.active);
  const pairs = on.flatMap((a, i) => on.slice(i).map((b) => ({ a, b })));
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">أسعار ابعت أي حاجة</h1>
        <p className="text-sm text-tw-ink-2">
          سعر المشوار بين كل منطقتين، نفس السعر في الاتجاهين. المشوار من غير سعر مش متاح للعميل. العميل بيدفع كاش للطيار عند الاستلام.
        </p>
        <p className="mt-1 text-sm">الحجم: {SEND_SIZES.map((s) => `${sendSizeLabel(s)} +${formatMoney(sendSizeExtra(s))}`).join(' · ')}</p>
      </div>
      {pairs.length ? (
        <table className="w-full overflow-hidden rounded-2xl border border-tw-line text-sm">
          <thead className="bg-tw-surface text-start">
            <tr>
              <th className="p-3 text-start">المشوار</th>
              <th className="p-3 text-start">السعر (ج.م)</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {pairs.map(({ a, b }) => (
              <PriceRow key={`${a.id}-${b.id}`} zoneA={a} zoneB={b} table={table.data} />
            ))}
          </tbody>
        </table>
      ) : (
        <p className="text-sm text-tw-ink-2">أضف مناطق مفعّلة الأول من الإعدادات › المناطق.</p>
      )}
    </div>
  );
}

function PriceRow({ zoneA, zoneB, table }: { zoneA: { id: number; name: string }; zoneB: { id: number; name: string }; table: AdminSendPrices }) {
  const save = useSaveSendPrice();
  const current = sendPriceFor(table.prices, zoneA.id, zoneB.id);
  const [draft, setDraft] = useState(current === null ? '' : String(current));
  // The draft last saved: "تم الحفظ" shows only while the box still holds it.
  const [saved, setSaved] = useState<string | null>(null);
  const name = `${zoneA.name} ↔ ${zoneB.name}`;
  return (
    <tr className="border-t border-tw-line">
      <td className="p-3 font-semibold">{name}</td>
      <td className="p-3">
        <input
          aria-label={`سعر ${name}`}
          type="number"
          min={0}
          step="0.01"
          placeholder="مش متاح"
          value={draft}
          onChange={(e) => {
            // An old error goes once the box changes; a save still running keeps its spinner, so
            // a second save cannot start over it (review #17).
            if (!save.isPending) save.reset();
            setDraft(e.target.value);
          }}
          className="h-10 w-32 rounded-lg border border-tw-line px-3"
        />
        {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      </td>
      <td className="p-3">
        <div className="flex items-center gap-3">
          <Button
            disabled={!price(draft)}
            loading={save.isPending}
            onClick={() => {
              const sent = draft;
              save.mutate({ zoneA: zoneA.id, zoneB: zoneB.id, price: sent.trim() === '' ? null : Number(sent) }, { onSuccess: () => setSaved(sent) });
            }}
          >
            حفظ
          </Button>
          {saved !== null && saved === draft ? (
            <span role="status" className="font-semibold text-tw-ok">
              تم الحفظ
            </span>
          ) : null}
        </div>
      </td>
    </tr>
  );
}
