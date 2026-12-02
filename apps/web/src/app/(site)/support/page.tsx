import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { SupportPage } from '@/features/site/screens/SupportPage';

export const metadata: Metadata = { title: 'الدعم · Support | وصّل Wassal' };

/** The admin's numbers are read at each visit, so the page waits for a request instead of the build. */
async function Live() {
  await connection();
  return SupportPage();
}

export default function Page() {
  return (
    <Suspense>
      <Live />
    </Suspense>
  );
}
