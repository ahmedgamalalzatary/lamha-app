'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, formatMoney, presetPeriod, RECORD_KIND_LABELS, type ReportPeriod } from '@tawsela/shared';
import { useState } from 'react';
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
                <ul aria-label="المكافآت والمخالفات" className="flex flex-col divide-y divide-tw-line rounded-xl border border-tw-line text-sm">
                  {r.records.map((x) => (
                    <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                      <span>
                        <span className="font-semibold">{RECORD_KIND_LABELS[x.kind]}</span>: {x.regulation}، {x.reason}
                      </span>
                      <span className={`font-semibold whitespace-nowrap ${x.kind === 'reward' ? 'text-tw-ok' : 'text-tw-danger'}`}>
                        {x.kind === 'reward' ? '+' : '-'} {formatMoney(x.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <section className="flex flex-col gap-3">
                <h2 id="pr-top" className="text-lg font-bold">
                  الأكثر طلباً
                </h2>
                {r.topItems.length ? (
                  <div className="overflow-x-auto rounded-xl border border-tw-line">
                    <table aria-labelledby="pr-top" className="w-full text-start text-sm">
                      <thead className="bg-tw text-white">
                        <tr>
                          <th className="px-4 py-3 text-start font-semibold">المنتج</th>
                          <th className="px-4 py-3 text-start font-semibold">الكمية</th>
                          <th className="px-4 py-3 text-start font-semibold">المبيعات</th>
                        </tr>
                      </thead>
                      <tbody>
                        {r.topItems.map((t) => (
                          <tr key={t.name} className="border-t border-tw-line">
                            <td className="px-4 py-3">{t.name}</td>
                            <td className="px-4 py-3">{t.quantity}</td>
                            <td className="px-4 py-3 whitespace-nowrap">{formatMoney(t.sales)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-tw-ink-2">مفيش طلبات اتسلمت في الفترة دي.</p>
                )}
              </section>
              <section className="flex flex-col gap-3">
                <h2 id="pr-hours" className="text-lg font-bold">
                  أوقات الذروة
                </h2>
                {/* One series: the count is written on each row; the bar only helps the eye. */}
                <div className="overflow-x-auto rounded-xl border border-tw-line">
                  <table aria-labelledby="pr-hours" className="w-full text-start text-sm">
                    <thead className="bg-tw text-white">
                      <tr>
                        <th className="px-4 py-2 text-start font-semibold">الساعة</th>
                        <th className="px-4 py-2 text-start font-semibold">الطلبات</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.hours.map((n, h) => (
                        <tr key={h} aria-label={`${hourLabel(h)}: ${n} طلب`} className="border-t border-tw-line">
                          <td className="w-20 px-4 py-1.5" dir="ltr">
                            {hourLabel(h)}
                          </td>
                          <td className="px-4 py-1.5">
                            <div className="flex items-center gap-2">
                              <div className="h-2 flex-1 rounded-full bg-tw-input">
                                <div className="h-2 rounded-full bg-tw" style={{ width: `${(n / busiest) * 100}%` }} aria-hidden />
                              </div>
                              <span className="w-8 text-end font-semibold">{n}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
