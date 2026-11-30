'use client';

import { useParams } from 'next/navigation';
import { CouponFormPage } from '@/features/offers/screens/CouponFormPage';

/** /marketing/coupons/[id] (D12): the add / edit page of a saved code. */
export default function EditCouponPage() {
  const { id } = useParams<{ id: string }>();
  return <CouponFormPage couponId={Number(id)} />;
}
