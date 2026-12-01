'use client';

import { ChartLine, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { type CellValue, type Column, DataTable } from '@/components/DataTable';
import { EmptyState } from '@/components/ui';
import { foldArabic } from '@/features/nav/admin-nav';

export { type CellValue, cellText } from '@/components/DataTable';

/** A report column: the table shows it, sorts and searches it, and Excel exports it (D0). */
export interface ReportColumn<T> extends Column<T> {
  value: (row: T) => CellValue;
}

type Key = string | number;

/**
 * The reports' table (D0): the dashboard's table (headers sort up, down, then back) with
 * "بحث سريع" over every column, and, when `onSelectedChange` is given, a selection box per row.
 */
export function ReportTable<T>({
  columns,
  rows,
  rowKey,
  selected,
  onSelectedChange,
  label,
}: {
  columns: ReportColumn<T>[];
  rows: T[];
  rowKey: (row: T) => Key;
  selected?: Key[];
  onSelectedChange?: (keys: Key[]) => void;
  /** The table's name, for screen readers; a page with several tables names each. */
  label?: string;
}) {
  const [query, setQuery] = useState('');
  const shown = useMemo(() => {
    const q = foldArabic(query);
    return q ? rows.filter((r) => columns.some((c) => foldArabic(String(c.value(r) ?? '')).includes(q))) : rows;
  }, [rows, columns, query]);

  if (!rows.length) return <EmptyState icon={ChartLine} title="مفيش بيانات في الفترة دي" message="جرّب فترة تانية." />;
  const pickedCount = onSelectedChange ? (selected ?? []).length : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <label className="flex h-11 w-full items-center gap-2 rounded-xl bg-tw-input px-3 focus-within:ring-2 focus-within:ring-tw/40 sm:max-w-xs">
          <Search className="size-4 shrink-0 text-tw-ink-2" aria-hidden />
          <input type="search" aria-label="بحث سريع" placeholder="بحث سريع" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-transparent text-sm outline-none" />
        </label>
        <span className="text-sm text-tw-ink-2">{shown.length} نتيجة</span>
        {pickedCount ? <span className="text-sm font-semibold text-tw-700">تم اختيار {pickedCount}</span> : null}
      </div>
      {shown.length ? (
        <DataTable label={label} columns={columns} rows={shown} rowKey={rowKey} selected={selected} onSelectedChange={onSelectedChange} />
      ) : (
        <p className="py-8 text-center text-sm text-tw-ink-2">مفيش نتائج للبحث ده</p>
      )}
    </div>
  );
}

const CAIRO_TIME = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "2026-11-10 10:30" in Cairo: a time column that sorts and exports in time order (written day first, it would not). */
export const cairoDateTime = (iso: string) => CAIRO_TIME.format(new Date(iso));
