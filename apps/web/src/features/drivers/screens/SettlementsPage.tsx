'use client';

import type { SettlementBalance } from '@tawsela/shared';
import { useState } from 'react';
import { Button } from '@/components/ui';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { useSettlements } from '../api/drivers';
import { DriverMoneyDialog, hasOpen, payerText } from '../components/DriverMoneyDialogs';

type Row = { driver: { id: number; name: string; phone: string }; balance: SettlementBalance };

/**
 * المندوبين › التصفير (D6) [Open: name and layout ours]: every courier's open balance since his last
 * تصفير, who pays whom, and his account to settle it.
 */
export function SettlementsPage() {
  const list = useSettlements();
  const [open, setOpen] = useState<Row['driver'] | null>(null);

  const columns: ReportColumn<Row>[] = [
    { key: 'name', label: 'المندوب', value: (r) => r.driver.name },
    { key: 'phone', label: 'الهاتف', value: (r) => r.driver.phone },
    { key: 'orders', label: 'طلبات من آخر تصفير', kind: 'number', value: (r) => r.balance.orders },
    { key: 'owed', label: 'ليه', kind: 'money', value: (r) => r.balance.owedToHim.total },
    { key: 'holds', label: 'عليه', kind: 'money', value: (r) => r.balance.heHolds.total },
    { key: 'difference', label: 'الفرق', kind: 'money', value: (r) => r.balance.difference },
    { key: 'payer', label: 'مين يدفع', value: (r) => payerText(r.balance, r.driver.name) },
    {
      key: 'actions',
      label: 'العمليات',
      value: () => null,
      render: (r) => (
        <Button tone={hasOpen(r.balance) ? 'primary' : 'soft'} aria-label={`حساب ${r.driver.name}`} onClick={() => setOpen(r.driver)}>
          الحساب والتصفير
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">التصفير</h1>
      <p className="text-sm text-tw-ink-2">
        ليه: أرباح مخدهاش كاش ونقاط السرعة والمكافآت. عليه: فلوس التطبيق اللي معاه من الطلبات (زي نسبة التطبيق في الخيار التاني) والمخالفات.
      </p>
      <ReportBody query={list}>
        {list.data ? <ReportTable columns={columns} rows={list.data} rowKey={(r) => r.driver.id} /> : null}
      </ReportBody>
      {open ? <DriverMoneyDialog driver={{ id: open.id, firstName: open.name, lastName: '', phone: open.phone }} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
