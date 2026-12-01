'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, formatMoney, presetPeriod, RECORD_KIND_LABELS, type ReportPeriod } from '@tawsela/shared';
import { useState } from 'react';
import { DataTable } from '@/components/DataTable';
import { useStoreReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';

/** "13:00": the hour's start, Latin digits (contract §7). */
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;

/**
 * /partner/reports (D4, demo #22): the store's own numbers for the period: its orders, the statement
 * (sales, the app's commission, its net, the cash its couriers handed over, and its rewards and
 * penalties from D5), the most ordered
 * items and the busy hours. [Open] Tawsilty's partner reports are not captured: the layout is ours.
 */
export function PartnerReportsPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useStoreReport(period);
  const r = report.data;
  const busiest = r ? Math.max(1, ...r.hours) : 1;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{r ? `التقارير: ${r.store.name}` : 'التقارير'}</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <section aria-labelledby="pr-orders" className="flex flex-col gap-3">
              <h2 id="pr-orders" className="text-lg font-bold">
                الطلبات
              </h2>
              <KpiCards
                items={[
                  { label: 'الطلبات', value: r.counts.placed, hint: 'اتعملت في الفترة' },
                  { label: 'اتسلمت', value: r.counts.delivered },
                  { label: 'اترفضت', value: r.counts.rejected },
                  { label: 'اتلغت', value: r.counts.cancelled },
                ]}
              />
            </section>
            <section aria-labelledby="pr-money" className="flex flex-col gap-3">
              <h2 id="pr-money" className="text-lg font-bold">
                كشف الحساب
              </h2>
              <KpiCards
                items={[
                  { label: 'المبيعات', value: r.statement.sales, kind: 'money', hint: 'من الطلبات اللي اتسلمت' },
                  { label: 'حق التطبيق', value: r.statement.commission, kind: 'money' },
                  { label: 'صافي المتجر', value: r.statement.net, kind: 'money' },
                  { label: 'استلمته من المناديب', value: r.statement.fromCouriers, kind: 'money', hint: 'كاش وقت استلام الطلب' },
                  { label: 'المكافآت', value: r.statement.rewards, kind: 'money' },
                  { label: 'المخالفات', value: r.statement.penalties, kind: 'money' },
                  { label: 'الصافي بعد المكافآت والمخالفات', value: r.statement.final, kind: 'money' },
                ]}
              />
              {r.records.length ? (
                <DataTable
                  label="المكافآت والمخالفات"
                  rows={r.records}
                  rowKey={(x) => x.id}
                  columns={[
                    { key: 'kind', label: 'النوع', value: (x) => RECORD_KIND_LABELS[x.kind], render: (x) => <span className="font-semibold">{RECORD_KIND_LABELS[x.kind]}</span> },
                    { key: 'regulation', label: 'اللائحة', value: (x) => x.regulation },
                    { key: 'reason', label: 'السبب', wrap: true, value: (x) => x.reason },
                    {
                      key: 'amount',
                      label: 'المبلغ',
                      kind: 'money',
                      value: (x) => (x.kind === 'reward' ? x.amount : -x.amount),
                      render: (x) => (
                        <span className={`font-semibold ${x.kind === 'reward' ? 'text-tw-ok' : 'text-tw-danger'}`}>
                          {x.kind === 'reward' ? '+' : '-'} {formatMoney(x.amount)}
                        </span>
                      ),
                    },
                  ]}
                />
              ) : null}
            </section>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <section className="flex min-w-0 flex-col gap-3">
                <h2 id="pr-top" className="text-lg font-bold">
                  الأكثر طلباً
                </h2>
                {r.topItems.length ? (
                  <DataTable
                    labelledBy="pr-top"
                    rows={r.topItems}
                    rowKey={(t) => t.name}
                    columns={[
                      { key: 'name', label: 'المنتج', value: (t) => t.name },
                      { key: 'quantity', label: 'الكمية', kind: 'number', value: (t) => t.quantity },
                      { key: 'sales', label: 'المبيعات', kind: 'money', value: (t) => t.sales },
                    ]}
                  />
                ) : (
                  <p className="text-sm text-tw-ink-2">مفيش طلبات اتسلمت في الفترة دي.</p>
                )}
              </section>
              <section className="flex min-w-0 flex-col gap-3">
                <h2 id="pr-hours" className="text-lg font-bold">
                  أوقات الذروة
                </h2>
                {/* One series: the count is written on each row; the bar only helps the eye. */}
                <DataTable
                  labelledBy="pr-hours"
                  rows={r.hours.map((n, h) => ({ h, n }))}
                  rowKey={(x) => x.h}
                  rowLabel={(x) => `${hourLabel(x.h)}: ${x.n} طلب`}
                  columns={[
                    { key: 'hour', label: 'الساعة', kind: 'number', value: (x) => x.h, render: (x) => <span dir="ltr">{hourLabel(x.h)}</span> },
                    {
                      key: 'orders',
                      label: 'الطلبات',
                      kind: 'number',
                      value: (x) => x.n,
                      render: (x) => (
                        <div className="flex min-w-40 items-center gap-2">
                          <div className="h-2 flex-1 rounded-full bg-tw-input">
                            <div className="h-2 rounded-full bg-tw" style={{ width: `${(x.n / busiest) * 100}%` }} aria-hidden />
                          </div>
                          <span className="w-8 text-end font-semibold">{x.n}</span>
                        </div>
                      ),
                    },
                  ]}
                />
              </section>
            </div>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
