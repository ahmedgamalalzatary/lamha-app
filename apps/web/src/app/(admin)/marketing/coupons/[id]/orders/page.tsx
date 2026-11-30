'use client';

import { useParams } from 'next/navigation';
import { CouponOrdersPage } from '@/features/offers/screens/CouponOrdersPage';

/** /marketing/coupons/[id]/orders (D12): طلبات الكوبون. */
export default function CouponOrdersRoute() {
  const { id } = useParams<{ id: string }>();
  return <CouponOrdersPage couponId={Number(id)} />;
}
