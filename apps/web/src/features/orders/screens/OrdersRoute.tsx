'use client';

import type { OrderStatus } from '@tawsela/shared';
import { useSearchParams } from 'next/navigation';
import { ORDER_TABS, OrdersPage } from './OrdersPage';

/** /orders?status=<status>: الرئيسية's cards open الطلبات on that tab (D2); &customer=<id>: one customer's (D14). */
export function OrdersRoute() {
  const params = useSearchParams();
  const asked = params.get('status');
  const customer = Number(params.get('customer'));
  return (
    <OrdersPage
      initialTab={asked && (ORDER_TABS as string[]).includes(asked) ? (asked as OrderStatus) : undefined}
      customerId={Number.isInteger(customer) && customer > 0 ? customer : undefined}
    />
  );
}
