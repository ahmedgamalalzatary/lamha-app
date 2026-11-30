'use client';

import { cairoDay, type CourierSpeed, DEFAULT_REPORT_PRESET, presetPeriod, type ReportPeriod, SPEED_MIN_ORDERS, type SpeedReport, type StoreSpeed } from '@tawsela/shared';
import { useState } from 'react';
import { useSpeedReport } from '../api/reports';
import { type Kpi, KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Grid, Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const STORE_COLUMNS: ReportColumn<StoreSpeed>[] = [
  { key: 'name', label: 'المورد', value: (s) => s.name },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (s) => s.orders },
  { key: 'accept', label: 'القبول (دقيقة)', kind: 'number', value: (s) => s.accept },
  { key: 'prepare', label: 'التجهيز (دقيقة)', kind: 'number', value: (s) => s.prepare },
  { key: 'total', label: 'القبول والتجهيز (دقيقة)', kind: 'number', value: (s) => s.total },
];

const COURIER_COLUMNS: ReportColumn<CourierSpeed>[] = [
  { key: 'name', label: 'المندوب', value: (c) => c.name },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
  { key: 'take', label: 'أخذ الطلب (دقيقة)', kind: 'number', value: (c) => c.take },
];

const minutes = (n: number | null) => (n === null ? '' : `${n} دقيقة`);

/** A fastest or slowest card: the name, and its minutes under it. */
const ranked = (label: string, r: SpeedReport['fastest']['store']): Kpi => ({
  label,
  value: r?.name ?? '',
  kind: 'text',
  hint: r ? minutes(r.minutes) : `من ${SPEED_MIN_ORDERS} طلبات أو أكتر لكل واحد`,
});

/**
 * التقارير › تقرير سرعة القبول والتجهيز (D10): for the orders placed in the period, each store's
 * minutes to accept (placed → قيد التجهيز) and to prepare (→ تم التجهيز), each courier's from the
 * offer to taking it, and the fastest and slowest.
 */
export function SpeedReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useSpeedReport(period);
  const r = report.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">تقرير سرعة القبول والتجهيز</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'متوسط وقت القبول', value: minutes(r.kpis.accept), kind: 'text', hint: `من الطلب لقيد التجهيز، ${r.kpis.accepted} طلب` },
                { label: 'متوسط وقت التجهيز', value: minutes(r.kpis.prepare), kind: 'text', hint: 'من قيد التجهيز لتم التجهيز' },
                { label: 'متوسط وقت أخذ الطلب', value: minutes(r.kpis.take), kind: 'text', hint: `من عرض الطلب للمندوب لحد ما ياخده، ${r.kpis.taken} طلب` },
                ranked('أسرع مورد', r.fastest.store),
                ranked('أبطأ مورد', r.slowest.store),
                ranked('أسرع مندوب', r.fastest.courier),
                ranked('أبطأ مندوب', r.slowest.courier),
              ]}
            />
            <p className="text-xs text-tw-ink-2">
              الطلبات حسب وقت الطلب. طلب الصيدلية بيتحسب قبوله لحد ما الصيدلية تسعّره. الطلب اللي الإدارة إدته لمندوب (🛵) مش داخل في وقت أخذ الطلب.
            </p>
            <Grid>
              <Section id="speed-stores" title="الموردين" period={period} columns={STORE_COLUMNS} rows={r.stores} rowKey={(s) => s.id} />
              <Section id="speed-couriers" title="المندوبين" period={period} columns={COURIER_COLUMNS} rows={r.couriers} rowKey={(c) => c.id} />
            </Grid>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
