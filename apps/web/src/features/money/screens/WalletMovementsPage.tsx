'use client';

import {
  cairoDay,
  DEFAULT_REPORT_PRESET,
  presetPeriod,
  type ReportPeriod,
  WALLET_KIND_LABELS,
  WALLET_KINDS,
  WALLET_REASON_LABELS,
  WALLET_REASONS,
  type WalletKind,
  type WalletMovements,
  type WalletReason,
} from '@tawsela/shared';
import { useState } from 'react';
import { SelectField } from '@/components/ui';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { Section } from '@/features/reports/components/ReportSection';
import { cairoDateTime, type ReportColumn } from '@/features/reports/components/ReportTable';
import { useWalletMovements } from '../api/money';

type Row = WalletMovements['rows'][number];

const COLUMNS: ReportColumn<Row>[] = [
  { key: 'at', label: 'الوقت', value: (m) => cairoDateTime(m.at) },
  { key: 'customer', label: 'العميل', value: (m) => m.customer.name },
  { key: 'phone', label: 'رقم الموبايل', value: (m) => m.customer.phone },
  { key: 'kind', label: 'النوع', value: (m) => WALLET_KIND_LABELS[m.kind] },
  { key: 'reason', label: 'السبب', value: (m) => WALLET_REASON_LABELS[m.reason] },
  { key: 'amount', label: 'المبلغ', kind: 'money', value: (m) => m.amount },
  { key: 'note', label: 'الملاحظة', value: (m) => m.note },
  { key: 'order', label: 'الطلب', value: (m) => m.orderCode },
  { key: 'by', label: 'بواسطة', value: (m) => m.by ?? 'التطبيق' },
];

/**
 * العملاء › المحافظ › حركة المحافظ (D17): every addition and deduction in the period, whose, why, how
 * much, the order and who made it; filtered by kind and reason, with quick search and Excel.
 */
export function WalletMovementsPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const [kind, setKind] = useState<WalletKind | 'all'>('all');
  const [reason, setReason] = useState<WalletReason | 'all'>('all');
  const report = useWalletMovements(period, kind, reason);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">حركة المحافظ</h1>
      <div className="flex flex-wrap items-end gap-4">
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
        <SelectField label="النوع" value={kind} options={[{ value: 'all' as const, label: 'الكل' }, ...WALLET_KINDS.map((k) => ({ value: k, label: WALLET_KIND_LABELS[k] }))]} onChange={setKind} />
        <SelectField
          label="السبب"
          value={reason}
          options={[{ value: 'all' as const, label: 'كل الأسباب' }, ...WALLET_REASONS.map((r) => ({ value: r, label: WALLET_REASON_LABELS[r] }))]}
          onChange={setReason}
        />
      </div>
      <ReportBody query={report}>
        {report.data ? <Section id="movements" title="حركة المحافظ" period={period} columns={COLUMNS} rows={report.data.rows} rowKey={(m) => m.id} /> : null}
      </ReportBody>
    </div>
  );
}
