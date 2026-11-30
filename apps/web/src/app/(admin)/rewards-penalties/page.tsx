import { Suspense } from 'react';
import { RecordsRoute } from '@/features/regulations/screens/RecordsRoute';

// The search params (?q=) are only known in the browser, so the page waits for them inside Suspense.
export default function Page() {
  return (
    <Suspense>
      <RecordsRoute />
    </Suspense>
  );
}
