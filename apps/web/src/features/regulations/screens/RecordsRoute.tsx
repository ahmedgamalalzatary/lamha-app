'use client';

import { useSearchParams } from 'next/navigation';
import { RecordsPage } from './RecordsPage';

/** /rewards-penalties?q=<phone>: المندوبين › الحساب opens the courier's records (D5). */
export function RecordsRoute() {
  return <RecordsPage initialQuery={useSearchParams().get('q') ?? ''} />;
}
