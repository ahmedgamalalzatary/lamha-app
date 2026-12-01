'use client';

import type { ReportPeriod } from '@tawsela/shared';
import type { ReactNode } from 'react';
import { ExportButton } from './ExportButton';
import { type ReportColumn, ReportTable } from './ReportTable';

/** A titled report table with its own "تصدير Excel" (D8 onwards). */
export function Section<T>({
  id,
  title,
  period,
  columns,
  rows,
  rowKey,
  selected,
  onSelectedChange,
  actions,
  exportColumns,
}: {
  id: string;
  title: string;
  period: ReportPeriod;
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string | number;
  /** The selection box column (customer tables, for the send window). */
  selected?: (string | number)[];
  onSelectedChange?: (keys: (string | number)[]) => void;
  /** More buttons beside Excel (D13: the send window). */
  actions?: ReactNode;
  /** What Excel gets, when not every column (a column of buttons stays out). */
  exportColumns?: ReportColumn<T>[];
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={id} className="text-lg font-bold">
          {title}
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          <ExportButton title={title} period={period} columns={exportColumns ?? columns} rows={rows} />
        </div>
      </div>
      <ReportTable label={title} columns={columns} rows={rows} rowKey={rowKey} selected={selected} onSelectedChange={onSelectedChange} />
    </section>
  );
}

/** Two report tables side by side on a wide screen. */
export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 xl:grid-cols-2 [&>*]:min-w-0">{children}</div>;
}

/** "ملاحظات واقتراحات": a report's automatic notes, and the fixed rules they follow under "القواعد". */
export function ReportNotes({ notes, rules }: { notes: string[]; rules: readonly string[] }) {
  return (
    <section aria-labelledby="report-notes" className="flex flex-col gap-2 rounded-2xl border border-tw-line bg-white p-4">
      <h2 id="report-notes" className="text-lg font-bold">
        ملاحظات واقتراحات
      </h2>
      {notes.length ? (
        <ul aria-label="ملاحظات واقتراحات" className="list-disc ps-5 text-sm leading-7">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-tw-ink-2">مفيش ملاحظات في الفترة دي.</p>
      )}
      <details className="text-xs text-tw-ink-2">
        <summary className="cursor-pointer">القواعد</summary>
        <ul className="list-disc ps-5 leading-6">
          {rules.map((rule) => (
            <li key={rule}>{rule}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}
