'use client';

import { cairoDay, CURRENT_STATUSES, DEFAULT_REPORT_PRESET, orderStatusLabel, presetPeriod, type ReportPeriod } from '@tawsela/shared';
import Link from 'next/link';
import { useState } from 'react';
import { useHomeReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';

/**
 * الرئيسية (contract §11, D2): the orders going now, by status, each opening الطلبات on that tab; then
 * the picked period's numbers. المستلمة counts what was delivered in the period, by when it was
 * delivered [Owner, 2026-11-30]; sales and the app's commission come from those orders.
 */
export function HomePage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useHomeReport(period);
  const r = report.data;
  const going = r ? CURRENT_STATUSES.reduce((n, s) => n + r.current[s], 0) : 0;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">الرئيسية</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <section aria-labelledby="home-now" className="flex flex-col gap-3">
              <div className="flex items-baseline gap-3">
                <h2 id="home-now" className="text-lg font-bold">
                  الطلبات الحالية
                </h2>
                <span className="text-sm text-tw-ink-2">{going} طلب شغال دلوقتي</span>
              </div>
              <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
                {CURRENT_STATUSES.map((s) => (
                  <li key={s}>
                    <Link
                      href={`/orders?status=${s}`}
                      aria-label={`${orderStatusLabel(s)} ${r.current[s]}`}
                      className="flex flex-col gap-1 rounded-2xl border border-tw-line bg-white p-4 hover:border-tw"
                    >
                      <span className="text-sm text-tw-ink-2">{orderStatusLabel(s)}</span>
                      <span className="text-2xl font-bold text-tw-ink">{r.current[s]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="home-period" className="flex flex-col gap-3">
              <h2 id="home-period" className="text-lg font-bold">
                في الفترة
              </h2>
              <KpiCards
                items={[
                  { label: 'المستلمة', value: r.delivered, hint: 'اتوصلت في الفترة' },
                  { label: 'الطلبات', value: r.orders, hint: 'اتعملت في الفترة، أياً كانت نهايتها' },
                  { label: 'المبيعات', value: r.sales, kind: 'money', hint: 'إجمالي الطلبات المستلمة' },
                  { label: 'عمولة التطبيق', value: r.commission, kind: 'money', hint: 'من الطلبات المستلمة' },
                  { label: 'تسجيلات جديدة', value: r.signUps, hint: 'عملاء سجلوا في الفترة' },
                  { label: 'أول طلب', value: r.firstOrders, hint: 'عملاء استلموا أول طلب ليهم في الفترة' },
                ]}
              />
            </section>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
