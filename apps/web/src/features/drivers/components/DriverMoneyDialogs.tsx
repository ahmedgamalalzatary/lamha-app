'use client';

import { type DriverAccount, FEE_LIMITS, formatMoney, isFeeRuleOrNull, RECORD_KIND_LABELS, type SettlementBalance } from '@tawsela/shared';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, Dialog, DialogActions, ErrorLine, LoadState, Pill, Switch, TextField } from '@/components/ui';
import { useDriverMoney, useSetDriverFee, useSettle } from '../api/drivers';
import { useCan } from '@/features/auth/permissions';

export const fullName = (a: { firstName: string; lastName: string }) => `${a.firstName} ${a.lastName}`.trim();
const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });

/** "التطبيق يدفع لـكريم 23.00 ج.م", or that nobody pays. */
export function payerText(b: Pick<SettlementBalance, 'difference' | 'payer'>, name: string): string {
  if (b.payer === 'app') return `التطبيق يدفع لـ${name} ${formatMoney(b.difference)}`;
  if (b.payer === 'driver') return `${name} يدفع للتطبيق ${formatMoney(b.difference)}`;
  return 'مفيش فرق، محدش يدفع لحد';
}

/** Something is open: an order, a record or points since the last تصفير. */
export const hasOpen = (b: SettlementBalance) => b.orders > 0 || b.owedToHim.total > 0 || b.heHolds.total > 0;

type Driver = Pick<DriverAccount, 'id' | 'firstName' | 'lastName' | 'phone'>;

/**
 * المندوبين › الحساب [Open: names and layout ours]. التصفير (D6): what the app owes him (earnings
 * his cash did not cover, speed points, rewards) against what he holds (app money from his orders'
 * cash, penalties), the difference and who pays it; "تصفير" settles it, and the past ones are listed.
 * Then his rewards and penalties (D5) and his all-time فواتيري.
 */
export function DriverMoneyDialog({ driver, onClose }: { driver: Driver; onClose: () => void }) {
  const money = useDriverMoney(driver.id);
  const settle = useSettle(driver.id);
  const can = useCan();
  const name = fullName(driver);
  // The balance the question asks about, kept as it was when it opened: a refresh meanwhile must not
  // change what the admin confirms; the API refuses if it changed (SETTLEMENT_CHANGED).
  const [confirming, setConfirming] = useState<SettlementBalance | null>(null);

  return (
    <Dialog title={`حساب ${name}`} onClose={onClose} wide>
      {money.isPending || money.isError ? (
        <LoadState error={money.isError ? errorMessage(money.error) : undefined} onRetry={() => void money.refetch()} />
      ) : (
        <>
          <section aria-labelledby="settle-title" className="flex flex-col gap-3 rounded-xl border border-tw-line p-4">
            <h3 id="settle-title" className="font-bold">
              التصفير
            </h3>
            <p className="text-xs text-tw-ink-2">{money.data.balance.orders} طلب من آخر تصفير</p>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <dl aria-label="ليه" className="flex flex-col gap-1">
                <dt className="font-bold text-tw-ok">ليه</dt>
                <dd>أرباح مخدهاش كاش: {formatMoney(money.data.balance.owedToHim.earnings)}</dd>
                <dd>
                  نقاط السرعة ({money.data.balance.owedToHim.points}): {formatMoney(money.data.balance.owedToHim.pointsCash)}
                </dd>
                <dd>المكافآت: {formatMoney(money.data.balance.owedToHim.rewards)}</dd>
                <dd className="font-bold">الإجمالي: {formatMoney(money.data.balance.owedToHim.total)}</dd>
              </dl>
              <dl aria-label="عليه" className="flex flex-col gap-1">
                <dt className="font-bold text-tw-danger">عليه</dt>
                <dd>فلوس التطبيق معاه: {formatMoney(money.data.balance.heHolds.appCash)}</dd>
                <dd>المخالفات: {formatMoney(money.data.balance.heHolds.penalties)}</dd>
                <dd className="font-bold">الإجمالي: {formatMoney(money.data.balance.heHolds.total)}</dd>
              </dl>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-tw-input p-3">
              <p className="font-bold">{payerText(money.data.balance, name)}</p>
              {can('drivers.settle') ? (
                <Button disabled={!hasOpen(money.data.balance)} onClick={() => setConfirming(money.data.balance)}>
                  تصفير
                </Button>
              ) : null}
            </div>
            {settle.isError ? <ErrorLine>{errorMessage(settle.error)}</ErrorLine> : null}
            {money.data.settlements.length ? (
              <DataTable
                label="التصفيرات"
                rows={money.data.settlements}
                rowKey={(x) => x.id}
                columns={[
                  { key: 'date', label: 'التاريخ', value: (x) => x.createdAt, render: (x) => <span dir="ltr">{DATE.format(new Date(x.createdAt))}</span> },
                  { key: 'orders', label: 'الطلبات', kind: 'number', value: (x) => x.orders },
                  { key: 'owed', label: 'ليه', kind: 'money', value: (x) => x.owedToHim },
                  { key: 'holds', label: 'عليه', kind: 'money', value: (x) => x.heHolds },
                  { key: 'diff', label: 'الفرق', kind: 'money', value: (x) => x.difference, render: (x) => <span className="font-semibold">{formatMoney(x.difference)}</span> },
                  { key: 'payer', label: 'مين دفع', value: (x) => (x.payer === 'app' ? 'التطبيق' : x.payer === 'driver' ? 'المندوب' : null) },
                  { key: 'by', label: 'بواسطة', value: (x) => x.by?.name ?? null },
                ]}
              />
            ) : (
              <p className="text-sm text-tw-ink-2">لسه متعملش تصفير</p>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-bold">المكافآت والمخالفات</h3>
            <Link href={`/rewards-penalties?q=${encodeURIComponent(driver.phone)}`} className="text-sm font-semibold text-tw-700 underline">
              إضافة أو تعديل
            </Link>
          </div>
          {money.data.records.length === 0 ? (
            <p className="text-sm text-tw-ink-2">لا توجد مكافآت ولا مخالفات</p>
          ) : (
            <DataTable
              label="المكافآت والمخالفات"
              rows={money.data.records}
              rowKey={(r) => r.id}
              columns={[
                { key: 'kind', label: 'النوع', value: (r) => RECORD_KIND_LABELS[r.kind], render: (r) => <Pill tone={r.kind === 'reward' ? 'ok' : 'danger'}>{RECORD_KIND_LABELS[r.kind]}</Pill> },
                {
                  key: 'amount',
                  label: 'المبلغ',
                  kind: 'money',
                  value: (r) => r.amount,
                  render: (r) => <span className={`font-semibold ${r.kind === 'reward' ? 'text-tw-ok' : 'text-tw-danger'}`}>{formatMoney(r.amount)}</span>,
                },
                { key: 'regulation', label: 'اللائحة', value: (r) => r.regulation },
                { key: 'reason', label: 'السبب', wrap: true, value: (r) => r.reason },
                { key: 'order', label: 'الطلب', value: (r) => (r.order ? `#${r.order.code}` : null), render: (r) => (r.order ? <span dir="ltr">#{r.order.code}</span> : '—') },
                { key: 'date', label: 'التاريخ', value: (r) => r.createdAt, render: (r) => <span dir="ltr">{DATE.format(new Date(r.createdAt))}</span> },
              ]}
            />
          )}

          <dl aria-label="من الأول" className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-xl bg-tw-input p-4 text-sm">
            <dt className="font-bold">صافي الأرباح من الأول (فواتيري)</dt>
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
        </>
      )}

      {confirming ? (
        <ConfirmDialog
          title="تصفير"
          message={`${payerText(confirming, name)}؟ بعد التصفير بيبدأ حسابه من الصفر، ونقاط السرعة بتتصرف معاه.`}
          busy={settle.isPending}
          onConfirm={() => settle.mutate({ difference: confirming.difference, payer: confirming.payer }, { onSettled: () => setConfirming(null) })}
          onClose={() => setConfirming(null)}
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
      {/* C1: an order priced by the distance table pays its row's تكلفة الكابتن. */}
      <p className="text-xs text-tw-ink-2">لا يطبّق على متاجر جدول المسافات: بياخد فيها تكلفة الكابتن من الجدول.</p>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: driver.id, fee: own ? fee : null }, { onSuccess: onClose })} />
    </Dialog>
  );
}
