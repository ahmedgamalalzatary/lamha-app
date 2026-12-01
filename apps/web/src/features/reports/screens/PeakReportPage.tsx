'use client';

import {
  cairoDay,
  DEFAULT_REPORT_PRESET,
  formatMoney,
  hourLabel,
  PEAK_NOTE_RULES,
  PEAK_SIZE,
  type PeakHour,
  type PeakReport,
  type PeakStore,
  presetPeriod,
  type ReportPeriod,
  WEEKDAY_LABELS,
} from '@tawsela/shared';
import { useState } from 'react';
import { ariaSort, compare, nextSort, type Sort, SortButton } from '@/components/DataTable';
import { usePeakReport } from '../api/reports';
import { ExportButton } from '../components/ExportButton';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Grid, ReportNotes, Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const TITLE = 'تقرير ساعات الذروة';
const HEAT_TITLE = 'الطلبات حسب اليوم والساعة';
const HOURS = Array.from({ length: 24 }, (_, h) => h);

const HOUR_COLUMNS: ReportColumn<PeakHour>[] = [
  { key: 'hour', label: 'الساعة', value: (h) => hourLabel(h.hour) },
  { key: 'peak', label: 'الذروة', value: (h) => (h.peak ? 'ذروة' : '') },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (h) => h.orders },
  { key: 'avg', label: 'متوسط في اليوم', kind: 'number', value: (h) => h.avgPerDay },
  { key: 'delivered', label: 'اتسلمت', kind: 'number', value: (h) => h.delivered },
  { key: 'cancelled', label: 'اتلغت', kind: 'number', value: (h) => h.cancelled },
  { key: 'late', label: 'اتأخرت', kind: 'number', value: (h) => h.late },
  { key: 'minutes', label: 'متوسط وقت التوصيل (دقيقة)', kind: 'number', value: (h) => h.deliveryMinutes },
  { key: 'value', label: 'متوسط قيمة الطلب', kind: 'money', value: (h) => h.value },
];

const STORE_COLUMNS: ReportColumn<PeakStore>[] = [
  { key: 'name', label: 'المورد', value: (s) => s.name },
  { key: 'peakOrders', label: 'طلبات الذروة', kind: 'number', value: (s) => s.peakOrders },
  { key: 'acceptPeak', label: 'القبول في الذروة (دقيقة)', kind: 'number', value: (s) => s.accept.peak },
  { key: 'acceptRest', label: 'القبول باقي اليوم', kind: 'number', value: (s) => s.accept.rest },
  { key: 'preparePeak', label: 'التجهيز في الذروة (دقيقة)', kind: 'number', value: (s) => s.prepare.peak },
  { key: 'prepareRest', label: 'التجهيز باقي اليوم', kind: 'number', value: (s) => s.prepare.rest },
  { key: 'slower', label: 'دقايق زيادة', kind: 'number', value: (s) => s.slower },
];

type HeatRow = { day: number; counts: number[] };
const HEAT_COLUMNS: ReportColumn<HeatRow>[] = [
  { key: 'day', label: 'اليوم', value: (r) => WEEKDAY_LABELS[r.day]! },
  ...HOURS.map((h) => ({ key: `h${h}`, label: `${h}:00`, kind: 'number' as const, value: (r: HeatRow) => r.counts[h]! })),
];

/** "12٪ / 5٪": the peak against the rest of the day; a dash for a side with nothing. */
const pair = (p: { peak: number | null; rest: number | null }, show: (n: number) => string) => `${p.peak === null ? '—' : show(p.peak)} / ${p.rest === null ? '—' : show(p.rest)}`;

/** Five steps of one colour, light to dark, by the cell's share of the busiest cell. */
const HEAT_STEPS = ['bg-white', 'bg-tw/10', 'bg-tw/25', 'bg-tw/50', 'bg-tw/75 text-white', 'bg-tw text-white'];
const step = (n: number, max: number) => (n && max ? HEAT_STEPS[Math.max(1, Math.ceil((n / max) * 5))]! : HEAT_STEPS[0]!);

/** The weekday × hour heat map: each cell's count, darker for more. */
function HeatMap({ report, period }: { report: PeakReport; period: ReportPeriod }) {
  const max = Math.max(0, ...report.heat.flat());
  const rows: HeatRow[] = report.heat.map((counts, day) => ({ day, counts }));
  // A header sorts the days: by name, or by that hour's orders (up, down, then the week's order).
  const [sort, setSort] = useState<Sort>(null);
  const by = (r: HeatRow) => (sort?.key === 'day' ? (WEEKDAY_LABELS[r.day] ?? '') : (r.counts[Number(sort?.key)] ?? 0));
  const shown = sort ? [...rows].sort((a, b) => compare(by(a), by(b), sort.dir)) : rows;
  const dirOf = (key: string) => (sort?.key === key ? sort.dir : undefined);
  return (
    <section aria-labelledby="peak-heat" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="peak-heat" className="text-lg font-bold">
          {HEAT_TITLE}
        </h2>
        <ExportButton title={HEAT_TITLE} period={period} columns={HEAT_COLUMNS} rows={rows} />
      </div>
      <div className="overflow-x-auto rounded-xl border border-tw-line bg-white">
        <table aria-label={HEAT_TITLE} className="w-full text-center text-xs">
          <thead>
            <tr>
              <th aria-sort={ariaSort(dirOf('day'))} className="px-2 py-2 text-start font-semibold">
                <SortButton label="اليوم" dir={dirOf('day')} onClick={() => setSort((s) => nextSort(s, 'day'))} />
              </th>
              {HOURS.map((h, i) => (
                <th key={h} scope="col" aria-sort={ariaSort(dirOf(String(i)))} className="px-1 py-2 font-medium text-tw-ink-2">
                  <SortButton label={h} dir={dirOf(String(i))} onClick={() => setSort((s) => nextSort(s, String(i)))} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.day} className="border-t border-tw-line">
                <th scope="row" className="px-2 py-1.5 text-start font-semibold whitespace-nowrap">
                  {WEEKDAY_LABELS[r.day]}
                </th>
                {r.counts.map((n, h) => (
                  <td
                    key={h}
                    aria-label={`${WEEKDAY_LABELS[r.day]} ${hourLabel(h)}: ${n} طلب`}
                    title={`${WEEKDAY_LABELS[r.day]} ${hourLabel(h)}: ${n} طلب`}
                    className={`min-w-8 border-s-2 border-white px-1 py-1.5 tabular-nums ${step(n, max)}`}
                  >
                    {n || ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-tw-ink-2">كل ما الخانة أغمق، الطلبات أكتر. الأيام والساعات بتوقيت القاهرة، حسب وقت الطلب.</p>
    </section>
  );
}

/**
 * التقارير › تقرير ساعات الذروة (D9): the orders placed in the period by Cairo hour and weekday: the
 * peak hour and the busiest day, how much of the work falls in the peak hours, late and cancelled
 * orders, delivery time and order value at peak against the rest, a heat map, a row per hour, the
 * suppliers slower at peak, and notes from fixed rules.
 */
export function PeakReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = usePeakReport(period);
  const r = report.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{TITLE}</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'ساعة الذروة', value: r.kpis.peakHour === null ? '' : hourLabel(r.kpis.peakHour), kind: 'text' },
                { label: 'أكتر يوم شغل', value: r.kpis.busiestDay === null ? '' : WEEKDAY_LABELS[r.kpis.busiestDay]!, kind: 'text', hint: 'أعلى متوسط طلبات' },
                { label: 'متوسط الطلبات في اليوم', value: r.kpis.avgPerDay, hint: `${r.kpis.orders} طلب في الفترة` },
                { label: 'تركيز الذروة', value: `${r.kpis.concentration}٪`, kind: 'text', hint: `من الطلبات في أكتر ${PEAK_SIZE} ساعات` },
                { label: 'التأخير: الذروة / باقي اليوم', value: pair(r.compare.late, (n) => `${n}٪`), kind: 'text', hint: 'من الطلبات اللي اتسلمت' },
                { label: 'الإلغاء: الذروة / باقي اليوم', value: pair(r.compare.cancelled, (n) => `${n}٪`), kind: 'text' },
                { label: 'وقت التوصيل: الذروة / باقي اليوم', value: pair(r.compare.deliveryMinutes, (n) => `${n} د`), kind: 'text', hint: 'من الطلب للتسليم' },
                { label: 'متوسط قيمة الطلب: الذروة / باقي اليوم', value: pair(r.compare.value, (n) => formatMoney(n)), kind: 'text' },
              ]}
            />
            <ReportNotes notes={r.notes} rules={PEAK_NOTE_RULES} />
            <HeatMap report={r} period={period} />
            <Grid>
              <Section id="peak-hours" title="ساعة بساعة" period={period} columns={HOUR_COLUMNS} rows={r.hours.filter((h) => h.orders)} rowKey={(h) => h.hour} />
              <Section id="peak-stores" title="موردين متضغطين في الذروة" period={period} columns={STORE_COLUMNS} rows={r.stores} rowKey={(s) => s.id} />
            </Grid>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
