'use client';

import {
  BUSIEST_SHARE,
  cairoDay,
  COURIER_MIN_ORDERS,
  COURIER_SPEED_LABELS,
  type CourierReport,
  type CourierSpeedBand,
  type CourierStat,
  DEFAULT_REPORT_PRESET,
  formatMoney,
  presetPeriod,
  type ReportPeriod,
  SPEED_BAND,
  type ZoneStat,
} from '@tawsela/shared';
import { useState } from 'react';
import { useCourierReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Grid, Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const minutes = (n: number) => `${n} دقيقة`;

/** A time in the speed's theme colour; the speed is also its own column, so colour is never alone. */
const SPEED_TONE: Record<CourierSpeedBand, string> = { fast: 'text-tw-ok font-semibold', normal: 'text-tw-ink', slow: 'text-tw-danger font-semibold' };

const COURIER_COLUMNS: ReportColumn<CourierStat>[] = [
  { key: 'name', label: 'المندوب', value: (c) => c.name },
  { key: 'phone', label: 'رقم الموبايل', value: (c) => c.phone },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
  { key: 'days', label: 'أيام الشغل', kind: 'number', value: (c) => c.days },
  { key: 'perDay', label: 'طلبات في اليوم', kind: 'number', value: (c) => c.perDay },
  { key: 'fees', label: 'قيمة التوصيل', kind: 'money', value: (c) => c.fees },
  { key: 'earnings', label: 'أرباحه', kind: 'money', value: (c) => c.earnings },
  { key: 'commission', label: 'حق التطبيق', kind: 'money', value: (c) => c.commission },
  { key: 'averageFee', label: 'متوسط الرسوم', kind: 'money', value: (c) => c.averageFee },
  { key: 'averageMinutes', label: 'متوسط الوقت (دقيقة)', kind: 'number', value: (c) => c.averageMinutes, render: (c) => <span className={SPEED_TONE[c.speed]}>{c.averageMinutes}</span> },
  { key: 'speed', label: 'السرعة', value: (c) => COURIER_SPEED_LABELS[c.speed] },
];

const TOP_COLUMNS: ReportColumn<CourierStat>[] = [
  { key: 'name', label: 'المندوب', value: (c) => c.name },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
  { key: 'averageMinutes', label: 'متوسط الوقت (دقيقة)', kind: 'number', value: (c) => c.averageMinutes, render: (c) => <span className={SPEED_TONE[c.speed]}>{c.averageMinutes}</span> },
];

const ZONE_COLUMNS: ReportColumn<ZoneStat>[] = [
  { key: 'zone', label: 'المنطقة', value: (z) => z.zone },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (z) => z.orders },
  { key: 'couriers', label: 'المندوبين', kind: 'number', value: (z) => z.couriers },
  { key: 'fees', label: 'قيمة التوصيل', kind: 'money', value: (z) => z.fees },
  { key: 'averageMinutes', label: 'متوسط الوقت (دقيقة)', kind: 'number', value: (z) => z.averageMinutes },
];

type Bucket = CourierReport['buckets'][number];
const BUCKET_COLUMNS: ReportColumn<Bucket>[] = [
  { key: 'label', label: 'طلباته في اليوم', value: (b) => b.label },
  { key: 'couriers', label: 'المندوبين', kind: 'number', value: (b) => b.couriers },
];

/**
 * التقارير › إحصائيات المندوبين (D16): the orders couriers delivered in the period, eight cards, the
 * top couriers, zones compared, couriers grouped by daily orders, and a table of every courier with
 * his time coloured by speed. The time runs from taking the order to تم التوصيل.
 */
export function CourierReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useCourierReport(period);
  const r = report.data;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">إحصائيات المندوبين</h1>
      <PeriodPicker value={period} onChange={setPeriod} today={today} />
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'الطلبات المسلّمة', value: r.kpis.orders },
                { label: 'المندوبين', value: r.kpis.couriers },
                { label: 'قيمة التوصيل', value: r.kpis.fees, kind: 'money', hint: `حق التطبيق منها ${formatMoney(r.kpis.commission)}` },
                { label: 'متوسط رسوم التوصيل', value: r.kpis.averageFee, kind: 'money', hint: 'للطلب' },
                { label: 'متوسط وقت التوصيل', value: minutes(r.kpis.averageMinutes), kind: 'text', hint: 'من أخذ الطلب لحد تم التوصيل' },
                { label: 'طلبات المندوب في اليوم', value: r.kpis.perCourierDay, hint: 'في الأيام اللي اشتغلها' },
                { label: 'تركيز الشغل', value: `${r.kpis.concentration}٪`, kind: 'text', hint: `من الطلبات مع أكتر ${BUSIEST_SHARE * 100}٪ من المندوبين شغل` },
                {
                  label: 'الأبطأ',
                  value: r.kpis.slowest?.name ?? '',
                  kind: 'text',
                  hint: r.kpis.slowest ? minutes(r.kpis.slowest.minutes) : `من ${COURIER_MIN_ORDERS} طلبات أو أكتر`,
                },
              ]}
            />
            <p className="text-xs text-tw-ink-2">
              سريع: وقته أقل من المتوسط بـ {SPEED_BAND * 100}٪ أو أكتر، بطيء: أكتر منه بـ {SPEED_BAND * 100}٪ أو أكتر. الأسرع والأبطأ من {COURIER_MIN_ORDERS} طلبات أو أكتر.
            </p>
            <Grid>
              <Section id="top-most" title="الأكثر طلبات" period={period} columns={TOP_COLUMNS} rows={r.top.most} rowKey={(c) => c.id} />
              <Section id="top-fastest" title="الأسرع" period={period} columns={TOP_COLUMNS} rows={r.top.fastest} rowKey={(c) => c.id} />
              <Section id="top-slowest" title="الأبطأ" period={period} columns={TOP_COLUMNS} rows={r.top.slowest} rowKey={(c) => c.id} />
              <Section id="zones" title="المناطق" period={period} columns={ZONE_COLUMNS} rows={r.zones} rowKey={(z) => z.zone} />
              <Section id="daily" title="المندوبين حسب طلباتهم في اليوم" period={period} columns={BUCKET_COLUMNS} rows={r.buckets} rowKey={(b) => b.key} />
            </Grid>
            <Section id="couriers" title="كل المندوبين" period={period} columns={COURIER_COLUMNS} rows={r.couriers} rowKey={(c) => c.id} />
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
