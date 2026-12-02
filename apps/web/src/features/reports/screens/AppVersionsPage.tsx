'use client';

import { APP_PLATFORMS, type AppPlatform, type AppVersionRow, appVersionTotals, cairoDay, presetPeriod } from '@tawsela/shared';
import { useState } from 'react';
import { useAppVersionsReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { ReportBody } from '../components/ReportBody';
import { Grid, Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const PLATFORM_LABELS: Record<AppPlatform, string> = { android: 'Android', ios: 'iOS' };
const STATUS_LABELS: Record<AppVersionRow['status'], string> = { blocked: 'محظور', update: 'محتاج تحديث', ok: 'أحدث نسخة' };

const COLUMNS: ReportColumn<AppVersionRow>[] = [
  { key: 'build', label: 'الإصدار', kind: 'number', value: (r) => r.build },
  { key: 'status', label: 'الحالة', value: (r) => STATUS_LABELS[r.status] },
  { key: 'customers', label: 'العملاء', kind: 'number', value: (r) => r.customers },
  { key: 'drivers', label: 'المندوبين', kind: 'number', value: (r) => r.drivers },
  { key: 'partners', label: 'الموردين', kind: 'number', value: (r) => r.partners },
  { key: 'users', label: 'الإجمالي', kind: 'number', value: (r) => r.users },
  { key: 'older', label: 'على إصدارات أقدم', kind: 'number', value: (r) => r.older },
];

/**
 * التقارير › إصدارات التطبيق (contract §14): the customers, drivers and partners who used the app in
 * the last 30 days, per platform and build, so an old build is kept until nobody is on it. "على
 * إصدارات أقدم" is how many a minBuild of that build would lock out.
 */
export function AppVersionsPage() {
  const [period] = useState(() => presetPeriod('last30', cairoDay(new Date())));
  const report = useAppVersionsReport();
  const r = report.data;
  const totals = r ? appVersionTotals(r.rows) : null;

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">إصدارات التطبيق</h1>
      <ReportBody query={report}>
        {r && totals ? (
          <>
            <KpiCards
              items={APP_PLATFORMS.flatMap((p) => [
                { label: `نشط على ${PLATFORM_LABELS[p]}`, value: totals[p].users, kind: 'number' as const },
                { label: `أحدث نسخة على ${PLATFORM_LABELS[p]}`, value: totals[p].latest, kind: 'number' as const, hint: `الإصدار ${r.policy[p].latestBuild} أو أحدث` },
                { label: `نسخة أقدم على ${PLATFORM_LABELS[p]}`, value: totals[p].older, kind: 'number' as const, hint: `أقل إصدار شغال ${r.policy[p].minBuild}` },
              ])}
            />
            <p className="text-xs text-tw-ink-2">
              الحسابات اللي استخدمت التطبيق في آخر {r.days} يوم، كل حساب على آخر إصدار فتح بيه. الزوار من غير حساب والإدارة مش محسوبين. &quot;على إصدارات أقدم&quot; = عدد اللي
              هيتقفل عليهم التطبيق لو بقى أقل إصدار شغال هو الإصدار ده.
            </p>
            <Grid>
              {APP_PLATFORMS.map((p) => (
                <Section
                  key={p}
                  id={`app-versions-${p}`}
                  title={PLATFORM_LABELS[p]}
                  period={period}
                  columns={COLUMNS}
                  rows={r.rows.filter((row) => row.platform === p)}
                  rowKey={(row) => row.build}
                />
              ))}
            </Grid>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
