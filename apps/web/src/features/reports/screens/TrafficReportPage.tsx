'use client';

import {
  cairoDay,
  DEFAULT_REPORT_PRESET,
  formatDay,
  hourLabel,
  presetPeriod,
  type ReportPeriod,
  TRAFFIC_KIND_LABELS,
  type TrafficDay,
  type TrafficHourOfDay,
  type TrafficRow,
} from '@tawsela/shared';
import { useState } from 'react';
import { useTrafficReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Grid, Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const TITLE = 'تقرير الزيارات';

/** "20/12/2026, 21:05:07" in Cairo. */
const when = (iso: string | null | undefined, seconds = false) =>
  iso ? new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }) : '';
/** "21:05" in Cairo. */
const clock = (iso: string | null, seconds = false) =>
  iso ? new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hourCycle: 'h23' }) : '';

const DAY_COLUMNS: ReportColumn<TrafficDay>[] = [
  { key: 'day', label: 'اليوم', value: (d) => formatDay(`${d.day}T12:00:00Z`) },
  { key: 'requests', label: 'الطلبات للسيرفر', kind: 'number', value: (d) => d.requests },
  { key: 'people', label: 'الأشخاص', kind: 'number', value: (d) => d.people },
  { key: 'customer', label: TRAFFIC_KIND_LABELS.customer, kind: 'number', value: (d) => d.kinds.customer },
  { key: 'partner', label: TRAFFIC_KIND_LABELS.partner, kind: 'number', value: (d) => d.kinds.partner },
  { key: 'driver', label: TRAFFIC_KIND_LABELS.driver, kind: 'number', value: (d) => d.kinds.driver },
  { key: 'admin', label: TRAFFIC_KIND_LABELS.admin, kind: 'number', value: (d) => d.kinds.admin },
  { key: 'guest', label: TRAFFIC_KIND_LABELS.guest, kind: 'number', value: (d) => d.kinds.guest },
  { key: 'peakSecond', label: 'أعلى ثانية', kind: 'number', value: (d) => d.peakSecond },
  { key: 'peakSecondAt', label: 'إمتى', value: (d) => clock(d.peakSecondAt, true) },
  { key: 'peakMinute', label: 'أعلى دقيقة', kind: 'number', value: (d) => d.peakMinute },
  { key: 'peakMinuteAt', label: 'إمتى', value: (d) => clock(d.peakMinuteAt) },
];

const HOUR_COLUMNS: ReportColumn<TrafficHourOfDay>[] = [
  { key: 'hour', label: 'الساعة', value: (h) => hourLabel(h.hour) },
  { key: 'requests', label: 'الطلبات للسيرفر', kind: 'number', value: (h) => h.requests },
  { key: 'perDay', label: 'متوسط في اليوم', kind: 'number', value: (h) => h.perDay },
  { key: 'people', label: 'متوسط الأشخاص', kind: 'number', value: (h) => h.people },
  { key: 'peakPeople', label: 'أكتر أشخاص', kind: 'number', value: (h) => h.peakPeople },
  { key: 'peakMinute', label: 'أعلى دقيقة', kind: 'number', value: (h) => h.peakMinute },
  { key: 'peakSecond', label: 'أعلى ثانية', kind: 'number', value: (h) => h.peakSecond },
];

const BUSY_COLUMNS: ReportColumn<TrafficRow>[] = [
  { key: 'at', label: 'الساعة', value: (h) => when(h.at) },
  { key: 'requests', label: 'الطلبات للسيرفر', kind: 'number', value: (h) => h.requests },
  { key: 'people', label: 'الأشخاص', kind: 'number', value: (h) => h.people },
  { key: 'peakMinute', label: 'أعلى دقيقة', kind: 'number', value: (h) => h.peakMinute },
  { key: 'peakSecond', label: 'أعلى ثانية', kind: 'number', value: (h) => h.peakSecond },
];

/**
 * التقارير › تقرير الزيارات [Owner, 2026-12-20]: every request the app, the dashboard and the store
 * tablets send to the API, and the people sending them: the average a second and a minute, the busiest
 * second, minute, hour and day, the most people at once, a row per day and per hour of the day. The
 * counts are written once a minute, so the last minute shows a minute later.
 */
export function TrafficReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useTrafficReport(period);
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
                { label: 'الطلبات للسيرفر', value: r.kpis.requests, hint: 'كل طلب من التطبيق ولوحة التحكم وأجهزة الموردين' },
                { label: 'المتوسط في الثانية', value: r.kpis.perSecond, hint: `${r.kpis.perMinute} في الدقيقة` },
                { label: 'أعلى ثانية', value: r.kpis.peakSecond?.requests ?? 0, hint: when(r.kpis.peakSecond?.at, true) },
                { label: 'أعلى دقيقة', value: r.kpis.peakMinute?.requests ?? 0, hint: when(r.kpis.peakMinute?.at) },
                { label: 'أعلى ساعة', value: r.kpis.peakHour?.requests ?? 0, hint: when(r.kpis.peakHour?.at) },
                { label: 'أعلى يوم', value: r.kpis.peakDay?.requests ?? 0, hint: r.kpis.peakDay ? formatDay(`${r.kpis.peakDay.day}T12:00:00Z`) : '' },
                { label: 'متوسط الأشخاص في اليوم', value: r.kpis.peoplePerDay },
                { label: 'أكتر أشخاص في يوم', value: r.kpis.peopleDay?.people ?? 0, hint: r.kpis.peopleDay ? formatDay(`${r.kpis.peopleDay.day}T12:00:00Z`) : '' },
                { label: 'أكتر أشخاص في ساعة', value: r.kpis.peopleHour?.people ?? 0, hint: when(r.kpis.peopleHour?.at) },
                { label: 'أكتر أشخاص في دقيقة', value: r.kpis.peopleMinute },
              ]}
            />
            <p className="text-xs text-tw-ink-2">
              {r.since ? `العد شغال من ${when(r.since)}. ` : 'لسه مفيش عد. '}
              الأرقام بتتسجل كل دقيقة، والأوقات بتوقيت القاهرة. الشخص صاحب حساب بيتعد مرة واحدة، والزائر من غير حساب بيتعد بعنوان الشبكة، فكذا زائر على نفس شبكة الموبايل ممكن يتعدوا واحد.
            </p>
            <Section id="traffic-days" title="يوم بيوم" period={period} columns={DAY_COLUMNS} rows={r.daily} rowKey={(d) => d.day} />
            <Grid>
              <Section id="traffic-hours" title="ساعات اليوم" period={period} columns={HOUR_COLUMNS} rows={r.hourly.filter((h) => h.requests)} rowKey={(h) => h.hour} />
              <Section id="traffic-busiest" title="أكتر الساعات زحمة" period={period} columns={BUSY_COLUMNS} rows={r.busiestHours} rowKey={(h) => h.at} />
            </Grid>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
