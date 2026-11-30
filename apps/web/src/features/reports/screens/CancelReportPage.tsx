'use client';

import {
  CANCEL_NOTE_RULES,
  CANCEL_PARTY_LABELS,
  type CancelGroup,
  type CancelRow,
  type CancelsReport,
  cairoDay,
  cancelReasonLabel,
  DEFAULT_REPORT_PRESET,
  hourLabel,
  orderStatusLabel,
  presetPeriod,
  type ReportPeriod,
} from '@tawsela/shared';
import { type ReactNode, useState } from 'react';
import { useCancelReport } from '../api/reports';
import { ExportButton } from '../components/ExportButton';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { type ReportColumn, ReportTable } from '../components/ReportTable';

const TITLE = 'تقرير الطلبات الملغية';

const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const when = (iso: string) => WHEN.format(new Date(iso));

const GROUP_COLUMNS = (label: string): ReportColumn<CancelGroup>[] => [
  { key: 'label', label, value: (g) => g.label },
  { key: 'count', label: 'العدد', kind: 'number', value: (g) => g.count },
  { key: 'share', label: 'النسبة ٪', kind: 'number', value: (g) => g.share },
];

type Hour = { hour: number; count: number };
const HOUR_COLUMNS: ReportColumn<Hour>[] = [
  { key: 'hour', label: 'الساعة', value: (h) => hourLabel(h.hour) },
  { key: 'count', label: 'العدد', kind: 'number', value: (h) => h.count },
];

type Day = CancelsReport['daily'][number];
const DAY_COLUMNS: ReportColumn<Day>[] = [
  { key: 'day', label: 'اليوم', value: (d) => d.day },
  { key: 'count', label: 'الإلغاءات', kind: 'number', value: (d) => d.count },
  { key: 'total', label: 'الإجمالي لحد اليوم', kind: 'number', value: (d) => d.total },
];

type Named = { id: number; name: string; count: number; phone?: string };
const TOP_COLUMNS = (label: string, phone = false): ReportColumn<Named>[] => [
  { key: 'name', label, value: (n) => n.name },
  ...(phone ? [{ key: 'phone', label: 'الموبايل', value: (n: Named) => n.phone ?? '' }] : []),
  { key: 'count', label: 'الإلغاءات', kind: 'number', value: (n) => n.count },
];

const ROW_COLUMNS: ReportColumn<CancelRow>[] = [
  { key: 'code', label: 'رقم الطلب', value: (r) => r.code },
  { key: 'at', label: 'وقت الإلغاء', value: (r) => when(r.cancelledAt) },
  { key: 'store', label: 'المورد', value: (r) => r.store.name },
  { key: 'customer', label: 'العميل', value: (r) => r.customer.name },
  { key: 'phone', label: 'الموبايل', value: (r) => r.customer.phone },
  { key: 'courier', label: 'المندوب', value: (r) => r.courier?.name ?? null },
  { key: 'status', label: 'الحالة', value: (r) => orderStatusLabel(r.status) },
  { key: 'stage', label: 'المرحلة', value: (r) => (r.stage ? orderStatusLabel(r.stage) : null) },
  { key: 'party', label: 'المسؤول', value: (r) => (r.party ? CANCEL_PARTY_LABELS[r.party] : 'غير محدد') },
  { key: 'reason', label: 'السبب', value: (r) => cancelReasonLabel(r.reason) },
  { key: 'note', label: 'ملاحظة', value: (r) => r.note },
  { key: 'value', label: 'القيمة', kind: 'money', value: (r) => r.value },
  { key: 'commission', label: 'حق التطبيق', kind: 'money', value: (r) => r.commission },
  { key: 'minutes', label: 'الدقائق للإلغاء', kind: 'number', value: (r) => r.minutes },
];

/** A titled table with its own "تصدير Excel". */
function Section<T>({ id, title, period, columns, rows, rowKey }: { id: string; title: string; period: ReportPeriod; columns: ReportColumn<T>[]; rows: T[]; rowKey: (row: T) => string | number }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        <ExportButton title={title} period={period} columns={columns} rows={rows} />
      </div>
      <ReportTable label={title} columns={columns} rows={rows} rowKey={rowKey} />
    </section>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 xl:grid-cols-2">{children}</div>;
}

/**
 * التقارير › تقرير الطلبات الملغية (D8): the orders cancelled or rejected in the period (by when they
 * stopped): the cards, notes from fixed rules, the groups by party, reason, stage and hour, each day
 * with a running total, the suppliers, customers and couriers with the most, and a row per order.
 */
export function CancelReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useCancelReport(period);
  const r = report.data;
  const hours: Hour[] = r ? r.byHour.flatMap((count, hour) => (count ? [{ hour, count }] : [])) : [];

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
                { label: 'الطلبات الملغية', value: r.kpis.count, hint: 'ملغية ومرفوضة' },
                { label: 'نسبة الإلغاء', value: `${r.kpis.rate}٪`, kind: 'text', hint: 'من الطلبات اللي خلصت في الفترة' },
                { label: 'قيمة الطلبات الملغية', value: r.kpis.value, kind: 'money' },
                { label: 'حق التطبيق الضايع', value: r.kpis.commission, kind: 'money' },
                { label: 'متوسط وقت الإلغاء', value: `${r.kpis.avgMinutes} دقيقة`, kind: 'text', hint: 'من الطلب للإلغاء' },
                { label: 'إلغاء متأخر', value: r.kpis.late, hint: 'بعد ما المورد بدأ يجهز' },
                { label: 'من غير سبب', value: r.kpis.uncategorized },
              ]}
            />
            <section aria-labelledby="cancel-notes" className="flex flex-col gap-2 rounded-2xl border border-tw-line bg-white p-4">
              <h2 id="cancel-notes" className="text-lg font-bold">
                ملاحظات واقتراحات
              </h2>
              {r.notes.length ? (
                <ul aria-label="ملاحظات واقتراحات" className="list-disc ps-5 text-sm leading-7">
                  {r.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-tw-ink-2">مفيش ملاحظات في الفترة دي.</p>
              )}
              <details className="text-xs text-tw-ink-2">
                <summary className="cursor-pointer">القواعد</summary>
                <ul className="list-disc ps-5 leading-6">
                  {CANCEL_NOTE_RULES.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ul>
              </details>
            </section>
            {r.kpis.count ? (
              <>
                <Grid>
                  <Section id="by-party" title="حسب المسؤول" period={period} columns={GROUP_COLUMNS('المسؤول')} rows={r.byParty} rowKey={(g) => g.key} />
                  <Section id="by-reason" title="حسب السبب" period={period} columns={GROUP_COLUMNS('السبب')} rows={r.byReason} rowKey={(g) => g.key} />
                  <Section id="by-stage" title="حسب المرحلة" period={period} columns={GROUP_COLUMNS('المرحلة')} rows={r.byStage} rowKey={(g) => g.key} />
                  <Section id="by-hour" title="حسب الساعة" period={period} columns={HOUR_COLUMNS} rows={hours} rowKey={(h) => h.hour} />
                </Grid>
                <Section id="by-day" title="يوم بيوم" period={period} columns={DAY_COLUMNS} rows={r.daily} rowKey={(d) => d.day} />
                <Grid>
                  <Section id="top-stores" title="أكتر الموردين إلغاءً" period={period} columns={TOP_COLUMNS('المورد')} rows={r.topStores} rowKey={(n) => n.id} />
                  <Section id="top-customers" title="أكتر العملاء إلغاءً" period={period} columns={TOP_COLUMNS('العميل', true)} rows={r.topCustomers} rowKey={(n) => n.id} />
                  <Section id="top-couriers" title="أكتر المندوبين إلغاءً" period={period} columns={TOP_COLUMNS('المندوب')} rows={r.topCouriers} rowKey={(n) => n.id} />
                </Grid>
              </>
            ) : null}
            <Section id="cancel-rows" title="الطلبات الملغية" period={period} columns={ROW_COLUMNS} rows={r.rows} rowKey={(row) => row.id} />
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
