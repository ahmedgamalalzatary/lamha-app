'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, type ExpenseMonth, type ExpensesReport, monthLabel, presetPeriod, type ReportPeriod } from '@tawsela/shared';
import { useState } from 'react';
import { ExportButton } from '@/features/reports/components/ExportButton';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { useExpensesReport } from '../api/expenses';

type CategoryRow = ExpensesReport['byCategory'][number];

const CATEGORY_COLUMNS: ReportColumn<CategoryRow>[] = [
  { key: 'name', label: 'القسم', value: (c) => c.name },
  { key: 'count', label: 'عدد المصاريف', kind: 'number', value: (c) => c.count },
  { key: 'amount', label: 'المبلغ', kind: 'money', value: (c) => c.amount },
  { key: 'share', label: 'النسبة ٪', kind: 'number', value: (c) => c.share },
];

const MONTH_COLUMNS: ReportColumn<ExpenseMonth>[] = [
  { key: 'month', label: 'الشهر', value: (m) => monthLabel(m.month) },
  { key: 'count', label: 'عدد المصاريف', kind: 'number', value: (m) => m.count },
  { key: 'amount', label: 'المبلغ', kind: 'money', value: (m) => m.amount },
];

/**
 * التقارير › تقرير المصاريف (D7): the period's expenses by category and by month, and the app's net:
 * its commission (from the orders delivered in the period) less what it spent.
 */
export function ExpensesReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useExpensesReport(period);
  const r = report.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">تقرير المصاريف</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'حق التطبيق', value: r.commission, kind: 'money', hint: 'من الطلبات اللي اتسلمت' },
                { label: 'المصاريف', value: r.total, kind: 'money', hint: `${r.count} مصروف` },
                { label: 'صافي التطبيق', value: r.net, kind: 'money', hint: 'حق التطبيق ناقص المصاريف' },
              ]}
            />
            <section aria-labelledby="ex-categories" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="ex-categories" className="text-lg font-bold">
                  حسب القسم
                </h2>
                <ExportButton title="المصاريف حسب القسم" period={period} columns={CATEGORY_COLUMNS} rows={r.byCategory} />
              </div>
              <ReportTable columns={CATEGORY_COLUMNS} rows={r.byCategory} rowKey={(c) => c.id} />
            </section>
            <section aria-labelledby="ex-months" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 id="ex-months" className="text-lg font-bold">
                  حسب الشهر
                </h2>
                <ExportButton title="المصاريف حسب الشهر" period={period} columns={MONTH_COLUMNS} rows={r.byMonth} />
              </div>
              <ReportTable columns={MONTH_COLUMNS} rows={r.byMonth} rowKey={(m) => m.month} />
            </section>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
