'use client';

import { type DriverAccount, FEE_LIMITS, formatMoney, isFeeRuleOrNull, RECORD_KIND_LABELS } from '@tawsela/shared';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ConfirmDialog, Dialog, DialogActions, ErrorLine, LoadState, Pill, Switch, Table, TextField } from '@/components/ui';
import { useDriverMoney, usePayOut, useSetDriverFee } from '../api/drivers';

const fullName = (a: { firstName: string; lastName: string }) => `${a.firstName} ${a.lastName}`.trim();
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * المندوبين › الحساب [Open: names and layout ours]: his فواتيري as he sees it (owner, 2026-11-26),
 * his speed points with "تم الصرف" when he is paid them in cash, and (D5) his rewards and penalties,
 * added and changed on المكافآت والمخالفات.
 */
export function DriverMoneyDialog({ driver, onClose }: { driver: DriverAccount; onClose: () => void }) {
  const money = useDriverMoney(driver.id);
  const payOut = usePayOut(driver.id);
  // The points the question asks about, kept as they were when it opened: a refresh meanwhile
  // must not change what the admin confirms paying.
  const [paying, setPaying] = useState<{ balance: number; value: number } | null>(null);

  return (
    <Dialog title={`حساب ${fullName(driver)}`} onClose={onClose}>
      {money.isPending || money.isError ? (
        <LoadState error={money.isError ? errorMessage(money.error) : undefined} onRetry={() => void money.refetch()} />
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-tw-input p-4 text-sm">
            <dt className="font-bold">صافي الأرباح (فواتيري)</dt>
            <dd className="font-bold text-tw-ok">{formatMoney(money.data.net)}</dd>
            <dt>أرباح التوصيل</dt>
            <dd>{formatMoney(money.data.earnings)}</dd>
            <dt>نقاط السرعة</dt>
            <dd>{formatMoney(money.data.pointsCash)}</dd>
            <dt>المكافآت</dt>
            <dd className="text-tw-ok">+ {formatMoney(money.data.rewards)}</dd>
            <dt>الخصومات والمخالفات</dt>
            <dd className="text-tw-danger">- {formatMoney(money.data.fines)}</dd>
          </dl>

          <div className="flex items-center justify-between gap-4 rounded-xl border border-tw-line p-4">
            <p className="text-sm">
              نقاط لم تُصرف: <span className="font-bold">{money.data.points.balance}</span> نقطة ({formatMoney(money.data.points.value)})
            </p>
            <Button tone="soft" disabled={money.data.points.balance <= 0} onClick={() => setPaying({ ...money.data.points })}>
              تم الصرف
            </Button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">المكافآت والمخالفات</h3>
            <Link href={`/rewards-penalties?q=${encodeURIComponent(driver.phone)}`} className="text-sm font-semibold text-tw-700 underline">
              إضافة أو تعديل
            </Link>
          </div>
          {money.data.records.length === 0 ? (
            <p className="text-sm text-tw-ink-2">لا توجد مكافآت ولا مخالفات</p>
          ) : (
            <Table headers={['النوع', 'المبلغ', 'اللائحة', 'السبب', 'الطلب', 'التاريخ']}>
              {money.data.records.map((r) => (
                <tr key={r.id} className="border-t border-tw-line">
                  <td className="px-4 py-2">
                    <Pill tone={r.kind === 'reward' ? 'ok' : 'danger'}>{RECORD_KIND_LABELS[r.kind]}</Pill>
                  </td>
                  <td className={`px-4 py-2 font-semibold whitespace-nowrap ${r.kind === 'reward' ? 'text-tw-ok' : 'text-tw-danger'}`}>{formatMoney(r.amount)}</td>
                  <td className="px-4 py-2">{r.regulation}</td>
                  <td className="px-4 py-2">{r.reason}</td>
                  <td className="px-4 py-2">{r.order ? `#${r.order.code}` : '—'}</td>
                  <td className="px-4 py-2" dir="ltr">
                    {DATE.format(new Date(r.createdAt))}
                  </td>
                </tr>
              ))}
            </Table>
          )}
          {payOut.isError ? <ErrorLine>{errorMessage(payOut.error)}</ErrorLine> : null}
        </>
      )}

      {paying ? (
        <ConfirmDialog
          title="تم الصرف"
          message={`صرفت لـ ${fullName(driver)} ${formatMoney(paying.value)} نقداً عن ${paying.balance} نقطة؟ يبدأ رصيد نقاطه من الصفر.`}
          busy={payOut.isPending}
          onConfirm={() => payOut.mutate(paying.balance, { onSettled: () => setPaying(null) })}
          onClose={() => setPaying(null)}
        />
      ) : null}
    </Dialog>
  );
}

type Draft = { baseFee: string; baseKm: string; perKm: string };
const KEYS = Object.keys(FEE_LIMITS) as (keyof Draft)[];

/** His own fee rule (§8.7): it changes only what he earns, never what the customer pays. */
export function DriverFeeDialog({ driver, onClose }: { driver: DriverAccount; onClose: () => void }) {
  const save = useSetDriverFee();
  const [own, setOwn] = useState(driver.fee !== null);
  const [draft, setDraft] = useState<Draft>(() => ({
    baseFee: String(driver.fee?.baseFee ?? ''),
    baseKm: String(driver.fee?.baseKm ?? ''),
    perKm: String(driver.fee?.perKm ?? ''),
  }));
  const fee = Object.fromEntries(KEYS.map((k) => [k, draft[k].trim() === '' ? Number.NaN : Number(draft[k])])) as Record<keyof Draft, number>;
  const ready = !own || isFeeRuleOrNull(fee);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [k]: e.target.value }));
  return (
    <Dialog title={`رسوم ${fullName(driver)}`} onClose={onClose}>
      <Switch label="رسوم خاصة به" checked={own} onChange={setOwn} />
      {own ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField label="الرسوم الأساسية (ج.م)" type="number" min={0} step="0.01" value={draft.baseFee} onChange={set('baseFee')} />
          <TextField label="تشمل أول (كم)" type="number" min={0} step="0.01" value={draft.baseKm} onChange={set('baseKm')} />
          <TextField label="لكل كيلو زيادة (ج.م)" type="number" min={0} step="0.01" value={draft.perKm} onChange={set('perKm')} />
        </div>
      ) : (
        <p className="text-sm text-tw-ink-2">يكسب رسوم التوصيل التي يدفعها العميل.</p>
      )}
      <p className="text-xs text-tw-ink-2">تغيّر أرباحه فقط ولا تغيّر ما يدفعه العميل، وتُحسب على الطلبات التي يأخذها بعد الحفظ.</p>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: driver.id, fee: own ? fee : null }, { onSuccess: onClose })} />
    </Dialog>
  );
}
