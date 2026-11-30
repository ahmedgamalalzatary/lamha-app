'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, presetPeriod, type ReportPeriod, type WalletsReport } from '@tawsela/shared';
import Link from 'next/link';
import { useState } from 'react';
import { customerColumns } from '@/features/reports/components/customer-columns';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { Section } from '@/features/reports/components/ReportSection';
import type { ReportColumn } from '@/features/reports/components/ReportTable';
import { useWallets } from '../api/money';

type Holder = WalletsReport['rows'][number];
type TopUp = WalletsReport['topUps'][number];

const HOLDER_COLUMNS: ReportColumn<Holder>[] = [
  ...customerColumns<Holder>(),
  { key: 'balance', label: 'الرصيد', kind: 'money', value: (c) => c.balance },
  { key: 'lastMove', label: 'آخر حركة', value: (c) => c.lastMove },
];

const TOP_UP_COLUMNS: ReportColumn<TopUp>[] = [
  ...customerColumns<TopUp>(),
  { key: 'added', label: 'اتضافله', kind: 'money', value: (c) => c.added },
  { key: 'times', label: 'مرات', kind: 'number', value: (c) => c.times },
];

/**
 * العملاء › المحافظ (D17): every balance with search and sort, and the customers the admin added most
 * to in the period; حركة المحافظ lists every movement.
 */
export function WalletsPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useWallets(period);
  const r = report.data;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">المحافظ</h1>
        <Link href="/customers/wallets/movements" className="text-sm font-semibold text-tw-700 hover:underline">
          حركة المحافظ
        </Link>
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'إجمالي الأرصدة', value: r.total, kind: 'money', hint: 'فلوس العملاء في المحافظ' },
                { label: 'عملاء معاهم رصيد', value: r.rows.length },
                { label: 'اتضاف من الإدارة في الفترة', value: r.topUps.reduce((n, t) => n + t.added, 0), kind: 'money' },
              ]}
            />
            <Section id="wallets" title="أرصدة المحافظ" period={{ from: today, to: today }} columns={HOLDER_COLUMNS} rows={r.rows} rowKey={(c) => c.id} />
            <div className="flex flex-col gap-3">
              <PeriodPicker value={period} onChange={setPeriod} today={today} />
              <Section id="top-ups" title="أكثر العملاء شحناً" period={period} columns={TOP_UP_COLUMNS} rows={r.topUps} rowKey={(c) => c.id} />
            </div>
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
