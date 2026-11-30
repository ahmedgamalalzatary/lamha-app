'use client';

import { cairoDay, type CouponOrders, orderStatusLabel } from '@tawsela/shared';
import Link from 'next/link';
import { useState } from 'react';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { Section } from '@/features/reports/components/ReportSection';
import type { ReportColumn } from '@/features/reports/components/ReportTable';
import { useCouponOrders, useCoupons } from '../api/offers';

type Row = CouponOrders['rows'][number];

const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

const COLUMNS: ReportColumn<Row>[] = [
  { key: 'code', label: 'رقم الطلب', value: (o) => o.code },
  { key: 'at', label: 'الوقت', value: (o) => WHEN.format(new Date(o.at)) },
  { key: 'customer', label: 'العميل', value: (o) => o.customer.name },
  { key: 'phone', label: 'رقم الموبايل', value: (o) => o.customer.phone },
  { key: 'store', label: 'المورد', value: (o) => o.store },
  { key: 'status', label: 'الحالة', value: (o) => orderStatusLabel(o.status) },
  { key: 'discount', label: 'الخصم', kind: 'money', value: (o) => o.discount },
  { key: 'total', label: 'إجمالي الطلب', kind: 'money', value: (o) => o.total },
];

/** /marketing/coupons/[id]/orders (D12) طلبات الكوبون: every order placed with the code, its uses and discount, search and Excel. */
export function CouponOrdersPage({ couponId }: { couponId: number }) {
  const [today] = useState(() => cairoDay(new Date()));
  const coupons = useCoupons();
  const orders = useCouponOrders(couponId);
  const coupon = coupons.data?.find((c) => c.id === couponId);
  const r = orders.data;
  const first = r?.rows.at(-1);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{`طلبات الكوبون ${coupon?.code ?? ''}`.trim()}</h1>
        <Link href="/marketing/coupons" className="text-sm font-semibold text-tw-ink-2 hover:text-tw">
          رجوع للكوبونات
        </Link>
      </div>
      <ReportBody query={orders}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'مرات الاستخدام', value: r.uses, hint: 'على طلبات لسه قايمة' },
                { label: 'إجمالي الخصم', value: r.discount, kind: 'money' },
                { label: 'كل الطلبات', value: r.rows.length, hint: 'بالمرفوضة والملغية' },
              ]}
            />
            <Section
              id="coupon-orders"
              title="طلبات الكوبون"
              period={{ from: first ? cairoDay(new Date(first.at)) : today, to: today }}
              columns={COLUMNS}
              rows={r.rows}
              rowKey={(o) => o.id}
            />
          </>
        ) : null}
      </ReportBody>
    </div>
  );
}
