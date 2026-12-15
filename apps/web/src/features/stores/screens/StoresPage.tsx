'use client';

import { formatMoney, VERTICALS, type Vertical, verticalLabel } from '@tawsela/shared';
import { Package, Pencil, Plus, Store } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { EmptyState, LoadState, Pill } from '@/components/ui';
import { useStores } from '../../catalog/api/catalog';
import { PAYOUT_SHORT } from '../../settings/payout';
import { useCan } from '@/features/auth/permissions';

type Tab = 'all' | Vertical;

/**
 * الموردين (contract §11, §1.1 A6): the stores in the orders-table look, with type tabs like the
 * orders page's status tabs. [Open] Tawsilty's stores page is not captured; this follows its orders page.
 */
export function StoresPage() {
  const stores = useStores();
  const can = useCan();
  const [tab, setTab] = useState<Tab>('all');
  const rows = stores.data?.filter((s) => tab === 'all' || s.vertical === tab) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">الموردين</h1>
        {can('stores.create') ? (
          <Link href="/stores/new" className="inline-flex h-11 items-center gap-2 rounded-full bg-tw px-6 text-sm font-semibold text-white hover:bg-tw-700">
            <Plus className="size-4" aria-hidden />
            إضافة متجر
          </Link>
        ) : null}
      </div>

      <div role="tablist" className="flex flex-wrap gap-2">
        {(['all', ...VERTICALS] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`h-10 rounded-full px-5 text-sm font-semibold ${tab === t ? 'bg-tw text-white' : 'bg-tw-input text-tw-ink-2 hover:bg-tw-50'}`}
          >
            {t === 'all' ? 'الكل' : verticalLabel(t)}
          </button>
        ))}
      </div>

      {stores.isPending || stores.isError ? (
        <LoadState error={stores.isError ? errorMessage(stores.error) : undefined} onRetry={() => void stores.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Store} title="لا توجد متاجر" message="أضف متجراً وسيُنشأ حساب المورد معه" />
      ) : (
        <DataTable
          label="الموردين"
          rows={rows}
          rowKey={(s) => s.id}
          columns={[
            { key: 'name', label: 'المتجر', value: (s) => s.name, render: (s) => <span className="font-semibold">{s.name}</span> },
            { key: 'type', label: 'النوع', value: (s) => verticalLabel(s.vertical) },
            { key: 'partner', label: 'حساب المورد', value: (s) => s.partners[0]?.phone ?? null, render: (s) => (s.partners[0] ? <span dir="ltr">{s.partners[0].phone}</span> : '—') },
            { key: 'payout', label: 'الدفع للمتجر', value: (s) => (s.payoutOption ? PAYOUT_SHORT[s.payoutOption] : 'حسب الإعدادات') },
            { key: 'minimum', label: 'الحد الأدنى', kind: 'money', value: (s) => s.minimumOrder, render: (s) => formatMoney(s.minimumOrder) },
            {
              key: 'status',
              label: 'الحالة',
              value: (s) => (s.active ? (s.isOpen ? 'مفتوح' : 'مغلق') : 'مخفي'),
              render: (s) => (s.active ? <Pill tone={s.isOpen ? 'ok' : 'danger'}>{s.isOpen ? 'مفتوح' : 'مغلق'}</Pill> : <Pill tone="muted">مخفي</Pill>),
            },
            {
              key: 'actions',
              label: 'العمليات',
              render: (s) => (
                <div className="-my-1 flex items-center gap-1">
                  <Link href={`/stores/${s.id}`} aria-label="تعديل" title="تعديل" className="grid size-9 place-items-center rounded-lg text-tw-ink-2 hover:bg-tw-50 hover:text-tw">
                    <Pencil className="size-4" aria-hidden />
                  </Link>
                  <Link
                    href={`/products?store=${s.id}`}
                    aria-label="المنتجات"
                    title="المنتجات"
                    className="grid size-9 place-items-center rounded-lg text-tw-ink-2 hover:bg-tw-50 hover:text-tw"
                  >
                    <Package className="size-4" aria-hidden />
                  </Link>
                </div>
              ),
            },
          ]}
        />
      )}
    </div>
  );
}
