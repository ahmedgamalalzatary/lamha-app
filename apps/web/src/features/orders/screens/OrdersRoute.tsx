'use client';

import type { OrderStatus } from '@tawsela/shared';
import { useSearchParams } from 'next/navigation';
import { ORDER_TABS, OrdersPage } from './OrdersPage';

/**
 * /orders?status=<status>: الرئيسية's cards open الطلبات on that tab (D2); &customer=<id>: one customer's (D14);
 * ?id=<order>: the admin bell's link, that one order whatever its status (A2).
 */
export function OrdersRoute() {
  const params = useSearchParams();
  const asked = params.get('status');
  const customer = Number(params.get('customer'));
  const order = Number(params.get('id'));
  // Keyed by the link: a new one (the bell, while this page is open) starts the page afresh.
  return (
    <OrdersPage
      key={params.toString()}
      initialTab={asked && (ORDER_TABS as string[]).includes(asked) ? (asked as OrderStatus) : undefined}
      customerId={Number.isInteger(customer) && customer > 0 ? customer : undefined}
      orderId={Number.isInteger(order) && order > 0 ? order : undefined}
    />
  );
}
