'use client';

import { type DeliveryTier, type TierProblem, tiersProblem } from '@tawsela/shared';
import { Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine, IconButton, LoadState, Switch } from '@/components/ui';
import { useCan } from '@/features/auth/permissions';
import { useDeliveryTiers, useSaveDeliveryTiers, useTiersForAllStores } from '../api/settings';

/**
 * الإعدادات › جدول مسافات التوصيل (C1, item 12; docs image item12): each row prices a distance band for
 * the stores on the table: the captain's amount, the customer's fee, the service fee and a discount off
 * the fee. "تفعيل لكل المتاجر" puts every store on it; each store also has its own switch in its form.
 */
export function DeliveryTiersPage() {
  const tiers = useDeliveryTiers();
  if (tiers.isPending || tiers.isError) {
    return <LoadState error={tiers.isError ? errorMessage(tiers.error) : undefined} onRetry={() => void tiers.refetch()} />;
  }
  return <TiersForm initial={tiers.data.tiers} storesOn={tiers.data.storesOn} storesTotal={tiers.data.storesTotal} />;
}

type Field = 'fromKm' | 'toKm' | 'driverAmount' | 'clientFee' | 'serviceFee' | 'discount';
type Row = Record<Field, string> & { key: number; discountOn: boolean };

const COLUMNS: { field: Exclude<Field, 'discount'>; label: string }[] = [
  { field: 'fromKm', label: 'أقل مسافة (كم)' },
  { field: 'toKm', label: 'أقصى مسافة (كم)' },
  { field: 'driverAmount', label: 'تكلفة الكابتن' },
  { field: 'clientFee', label: 'تكلفة العميل' },
  { field: 'serviceFee', label: 'رسوم الخدمة' },
];

const PROBLEMS: Record<TierProblem, string> = {
  range: 'أقصى مسافة لازم تكون أكبر من أقل مسافة',
  gap: 'في مسافة فاضية بينه وبين الصف اللي قبله',
  overlap: 'المسافة بتبدأ قبل نهاية الصف اللي قبله',
  discount: 'الخصم أكبر من تكلفة العميل',
  amount: 'راجع المبالغ: أرقام موجبة لحد قرشين بعد العلامة',
  many: 'الجدول أطول من المسموح',
};

let keys = 0;
const toRow = (t: DeliveryTier): Row => ({
  key: ++keys,
  fromKm: String(t.fromKm),
  toKm: String(t.toKm),
  driverAmount: String(t.driverAmount),
  clientFee: String(t.clientFee),
  serviceFee: String(t.serviceFee),
  discount: t.discount === null ? '' : String(t.discount),
  discountOn: t.discount !== null,
});
const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
const toTier = (r: Row): DeliveryTier => ({
  fromKm: num(r.fromKm),
  toKm: num(r.toKm),
  driverAmount: num(r.driverAmount),
  clientFee: num(r.clientFee),
  serviceFee: num(r.serviceFee),
  discount: r.discountOn ? num(r.discount) : null,
});

function TiersForm({ initial, storesOn, storesTotal }: { initial: DeliveryTier[]; storesOn: number; storesTotal: number }) {
  const can = useCan();
  const editable = can('pricing.tiers.manage');
  const save = useSaveDeliveryTiers();
  const allStores = useTiersForAllStores();
  const [rows, setRows] = useState<Row[]>(() => initial.map(toRow));
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const change = (next: (rows: Row[]) => Row[]) => {
    edits.current++;
    setSaved(false);
    setRows(next);
  };
  const set = (key: number, patch: Partial<Row>) => change((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const tiers = rows.map(toTier);
  const bad = tiersProblem(tiers);
  // An empty box reads as NaN, which tiersProblem already refuses.
  const problem = bad ? `الصف ${bad.row + 1}: ${PROBLEMS[bad.problem]}` : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">جدول مسافات التوصيل</h1>
          <p className="text-sm text-tw-ink-2">رسوم التوصيل ورسوم الخدمة وتكلفة الكابتن حسب المسافة، للمتاجر المفعّل لها الجدول.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold">{`مفعّل في ${storesOn} من ${storesTotal} متجر`}</p>
          {can('pricing.tiers.stores') ? (
            <>
              <Button loading={allStores.isPending && allStores.variables === true} onClick={() => allStores.mutate(true)}>
                تفعيل لكل المتاجر
              </Button>
              <Button tone="danger" loading={allStores.isPending && allStores.variables === false} onClick={() => allStores.mutate(false)}>
                إلغاء التفعيل لكل المتاجر
              </Button>
            </>
          ) : null}
        </div>
      </div>
      {allStores.error ? <ErrorLine>{errorMessage(allStores.error)}</ErrorLine> : null}

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-tw-line p-5 text-sm text-tw-ink-2">الجدول فاضي: كل المتاجر بتتحسب بقاعدة رسوم التوصيل.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-tw-line">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="bg-tw-50 text-tw-ink-2">
              <tr>
                {COLUMNS.map((c) => (
                  <th key={c.field} className="px-2 py-3 text-start font-semibold">
                    {c.label}
                  </th>
                ))}
                <th className="px-2 py-3 text-start font-semibold">خصم؟</th>
                <th className="px-2 py-3 text-start font-semibold">الخصم</th>
                <th className="px-2 py-3 text-start font-semibold">التكلفة بعد الخصم</th>
                {editable ? <th className="px-2 py-3 text-start font-semibold">حذف</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const n = i + 1;
                const tier = tiers[i]!;
                const after = tier.clientFee - (tier.discount ?? 0);
                return (
                  <tr key={r.key} className="border-t border-tw-line">
                    {COLUMNS.map((c) => (
                      <td key={c.field} className="px-2 py-2">
                        <Cell label={`${c.label} - صف ${n}`} value={r[c.field]} disabled={!editable} onChange={(v) => set(r.key, { [c.field]: v })} />
                      </td>
                    ))}
                    <td className="px-2 py-2">
                      <Switch label={`خصم؟ - صف ${n}`} checked={r.discountOn} disabled={!editable} onChange={(on) => set(r.key, { discountOn: on })} />
                    </td>
                    <td className="px-2 py-2">
                      <Cell label={`الخصم - صف ${n}`} value={r.discount} disabled={!editable || !r.discountOn} onChange={(v) => set(r.key, { discount: v })} />
                    </td>
                    <td className="px-2 py-2">
                      <input
                        aria-label={`التكلفة بعد الخصم - صف ${n}`}
                        readOnly
                        value={Number.isFinite(after) ? after.toFixed(2) : ''}
                        className="h-10 w-24 rounded-lg bg-tw-input px-3 text-tw-ink-2 outline-none"
                      />
                    </td>
                    {editable ? (
                      <td className="px-2 py-2">
                        <IconButton label={`حذف صف ${n}`} onClick={() => change((rs) => rs.filter((x) => x.key !== r.key))}>
                          <Trash2 className="size-4 text-tw-danger" aria-hidden />
                        </IconButton>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {problem ? <ErrorLine>{problem}</ErrorLine> : null}
      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      {editable ? (
        <div className="flex flex-wrap items-center gap-4">
          <Button
            tone="soft"
            onClick={() => {
              const last = rows.at(-1);
              change((rs) => [
                ...rs,
                { key: ++keys, fromKm: last?.toKm ?? '0', toKm: '', driverAmount: '', clientFee: '', serviceFee: '0', discount: '', discountOn: false },
              ]);
            }}
          >
            <Plus className="size-4" aria-hidden />
            إضافة صف
          </Button>
          <Button
            disabled={problem !== null}
            loading={save.isPending}
            className="min-w-40"
            onClick={() => {
              const sent = edits.current;
              save.mutate(tiers, { onSuccess: () => setSaved(edits.current === sent) });
            }}
          >
            حفظ الجدول
          </Button>
          {saved ? (
            <p role="status" className="text-sm font-semibold text-tw-ok">
              تم حفظ الجدول
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function Cell({ label, value, disabled, onChange }: { label: string; value: string; disabled: boolean; onChange: (v: string) => void }) {
  return (
    <input
      aria-label={label}
      type="number"
      min={0}
      step="0.01"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-24 rounded-lg bg-tw-input px-3 outline-none focus:ring-2 focus:ring-tw/40 disabled:opacity-60"
    />
  );
}
