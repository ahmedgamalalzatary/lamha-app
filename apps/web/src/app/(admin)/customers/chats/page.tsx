import { Suspense } from 'react';
import { ChatsRoute } from '@/features/chat/screens/ChatsRoute';

// The search params (?chat=) are only known in the browser, so the page waits for them inside Suspense.
export default function Page() {
  return (
    <Suspense>
      <ChatsRoute />
    </Suspense>
  );
}
