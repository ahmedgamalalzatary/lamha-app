'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, presetPeriod, type ReportPeriod, type RevenueRow } from '@tawsela/shared';
import { useState } from 'react';
import { useRevenueReport } from '../api/reports';
import { ExportButton } from '../components/ExportButton';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { type ReportColumn, ReportTable } from '../components/ReportTable';

const TITLE = 'تقرير الإيرادات';

const COLUMNS: ReportColumn<RevenueRow>[] = [
  { key: 'name', label: 'المورد', value: (r) => r.name },
  { key: 'orders', label: 'الطلبات المستلمة', kind: 'number', value: (r) => r.orders },
  { key: 'sales', label: 'المبيعات', kind: 'money', value: (r) => r.sales },
  { key: 'commission', label: 'حق التطبيق', kind: 'money', value: (r) => r.commission },
  { key: 'net', label: 'صافي المورد', kind: 'money', value: (r) => r.net },
];

/**
 * التقارير › تقرير الإيرادات (D4): from the orders delivered in the period, per supplier that sold, its
 * orders, the items' sales, the app's commission and what the supplier makes; the totals on top.
 * Rewards and penalties join each supplier's row with D5.
 */
export function RevenuePage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useRevenueReport(period);
  const r = report.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{TITLE}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodPicker value={period} onChange={setPeriod} today={today} />
          <ExportButton title={TITLE} period={period} columns={COLUMNS} rows={r?.rows ?? []} />
        </div>
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'موردين باعوا', value: r.suppliers },
                { label: 'الطلبات المستلمة', value: r.totals.orders },
                { label: 'المبيعات', value: r.totals.sales, kind: 'money', hint: 'أسعار المنتجات من غير التوصيل' },
                { label: 'ربح التطبيق', value: r.totals.commission, kind: 'money', hint: 'حق التطبيق' },
                { label: 'ربح الموردين', value: r.totals.net, kind: 'money', hint: 'بعد حق التطبيق وخصومات المورد' },
              ]}
            />
            <ReportTable columns={COLUMNS} rows={r.rows} rowKey={(row) => row.storeId} />
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
