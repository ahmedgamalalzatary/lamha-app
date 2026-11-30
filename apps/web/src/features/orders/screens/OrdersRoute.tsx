'use client';

import type { OrderStatus } from '@tawsela/shared';
import { useSearchParams } from 'next/navigation';
import { ORDER_TABS, OrdersPage } from './OrdersPage';

/** /orders?status=<status>: الرئيسية's cards open الطلبات on that tab (D2). */
export function OrdersRoute() {
  const asked = useSearchParams().get('status');
  return <OrdersPage initialTab={asked && (ORDER_TABS as string[]).includes(asked) ? (asked as OrderStatus) : undefined} />;
}
