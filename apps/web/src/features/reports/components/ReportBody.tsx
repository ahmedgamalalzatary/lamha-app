'use client';

import type { ReactNode } from 'react';
import { LoadState } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';

/** The parts of a React Query result a report needs. */
export interface ReportQuery {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
}

/** A report's loading block and its error with "إعادة المحاولة"; the report itself once it has data (D0). */
export function ReportBody({ query, children }: { query: ReportQuery; children: ReactNode }) {
  if (query.isPending || query.isError) {
    return (
      <div role={query.isError ? undefined : 'status'} aria-label={query.isError ? undefined : 'جاري التحميل'}>
        <LoadState error={query.isError ? errorMessage(query.error) : undefined} onRetry={() => void query.refetch()} />
      </div>
    );
  }
  return <>{children}</>;
}
