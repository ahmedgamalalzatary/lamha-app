import { Suspense } from 'react';
import { OrdersRoute } from '@/features/orders/screens/OrdersRoute';

// The search params (?status=) are only known in the browser, so the page waits for them inside Suspense.
export default function Page() {
  return (
    <Suspense>
      <OrdersRoute />
    </Suspense>
  );
}
