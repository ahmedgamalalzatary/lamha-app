'use client';

import type { OrderStatus } from '@tawsela/shared';
import { useSearchParams } from 'next/navigation';
import { ORDER_TABS, OrdersPage } from './OrdersPage';

/**
 * /orders?status=<a,b>: الرئيسية's cards open الطلبات filtered on that status (D2); ?q=: a search;
 * &customer=<id>: one customer's (D14); ?id=<order>: the admin bell's link, that one order whatever its
 * status (A2).
 */
export function OrdersRoute() {
  const params = useSearchParams();
  const statuses = (params.get('status') ?? '').split(',').filter((s): s is OrderStatus => (ORDER_TABS as string[]).includes(s));
  const customer = Number(params.get('customer'));
  const order = Number(params.get('id'));
  const customerId = Number.isInteger(customer) && customer > 0 ? customer : undefined;
  const orderId = Number.isInteger(order) && order > 0 ? order : undefined;
  // Keyed by the customer and the order only: a new bell link starts the page afresh, while the page's own
  // search and filter, kept in the address, never remount it (the box keeps its focus).
  return <OrdersPage key={`${customerId ?? ''}-${orderId ?? ''}`} initialStatus={statuses} initialQ={params.get('q') ?? ''} customerId={customerId} orderId={orderId} />;
}
