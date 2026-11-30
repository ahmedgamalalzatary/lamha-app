'use client';

import { formatMoney } from '@tawsela/shared';
import { ArrowDown, ArrowUp, ChartLine, Search } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { EmptyState } from '@/components/ui';
import { foldArabic } from '@/features/nav/admin-nav';

export type CellValue = string | number | null;

/** A report column: the table shows it, sorts and searches it, and Excel exports it (D0). */
export interface ReportColumn<T> {
  key: string;
  label: string;
  /** text by default; number and money sort as numbers and stay numbers in Excel. */
  kind?: 'text' | 'number' | 'money';
  value: (row: T) => CellValue;
  /** How the cell looks on the page, when not just its value. */
  render?: (row: T) => ReactNode;
}

/** A value as the page shows it: money with two decimals, nothing as a dash. */
export function cellText(column: Pick<ReportColumn<unknown>, 'kind'>, value: CellValue): string {
  if (value === null || value === '') return '—';
  if (column.kind === 'money' && typeof value === 'number') return formatMoney(value);
  return String(value);
}

type Key = string | number;
type Sort = { key: string; dir: 'asc' | 'desc' };

function compare(a: CellValue, b: CellValue, dir: Sort['dir']): number {
  // Empty values stay last both ways.
  if (a === null || a === '') return b === null || b === '' ? 0 : 1;
  if (b === null || b === '') return -1;
  const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ar');
  return dir === 'asc' ? order : -order;
}

/**
 * The reports' table (D0): click a header to sort (up, then down), "بحث سريع" over every column,
 * and, when `onSelectedChange` is given, a selection box as the first column (on the right in RTL)
 * with "اختيار الكل" for the rows shown.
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
  const [sort, setSort] = useState<Sort | null>(null);

  const shown = useMemo(() => {
    const q = foldArabic(query);
    const found = q ? rows.filter((r) => columns.some((c) => foldArabic(String(c.value(r) ?? '')).includes(q))) : rows;
    const column = sort && columns.find((c) => c.key === sort.key);
    return column ? [...found].sort((a, b) => compare(column.value(a), column.value(b), sort.dir)) : found;
  }, [rows, columns, query, sort]);

  if (!rows.length) return <EmptyState icon={ChartLine} title="مفيش بيانات في الفترة دي" message="جرّب فترة تانية." />;

  const picking = !!onSelectedChange;
  const picked = new Set(selected ?? []);
  const shownKeys = shown.map(rowKey);
  const allPicked = shownKeys.length > 0 && shownKeys.every((k) => picked.has(k));
  const toggleAll = () => {
    const rest = (selected ?? []).filter((k) => !shownKeys.includes(k));
    onSelectedChange?.(allPicked ? rest : [...rest, ...shownKeys]);
  };
  const toggle = (key: Key) => onSelectedChange?.(picked.has(key) ? (selected ?? []).filter((k) => k !== key) : [...(selected ?? []), key]);
  const sortBy = (key: string) => setSort((s) => ({ key, dir: s?.key === key && s.dir === 'asc' ? 'desc' : 'asc' }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex h-11 w-full max-w-xs items-center gap-2 rounded-xl bg-tw-input px-3 focus-within:ring-2 focus-within:ring-tw/40">
          <Search className="size-4 shrink-0 text-tw-ink-2" aria-hidden />
          <input type="search" aria-label="بحث سريع" placeholder="بحث سريع" value={query} onChange={(e) => setQuery(e.target.value)} className="w-full bg-transparent text-sm outline-none" />
        </label>
        <span className="text-sm text-tw-ink-2">{shown.length} نتيجة</span>
        {picking && picked.size ? <span className="text-sm font-semibold text-tw-700">تم اختيار {picked.size}</span> : null}
      </div>
      {shown.length ? (
        <div className="overflow-x-auto rounded-xl border border-tw-line">
          <table aria-label={label} className="w-full text-start text-sm">
            <thead className="bg-tw text-white">
              <tr>
                {picking ? (
                  <th className="w-10 px-4 py-3">
                    <input type="checkbox" aria-label="اختيار الكل" checked={allPicked} onChange={toggleAll} className="size-4 accent-white" />
                  </th>
                ) : null}
                {columns.map((c) => {
                  const dir = sort?.key === c.key ? sort.dir : undefined;
                  return (
                    <th key={c.key} aria-sort={dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined} className="px-4 py-3 text-start font-semibold whitespace-nowrap">
                      <button type="button" onClick={() => sortBy(c.key)} className="inline-flex items-center gap-1">
                        {c.label}
                        {dir === 'asc' ? <ArrowUp className="size-3.5" aria-hidden /> : dir === 'desc' ? <ArrowDown className="size-3.5" aria-hidden /> : null}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const key = rowKey(row);
                return (
                  <tr key={key} className="border-t border-tw-line">
                    {picking ? (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`اختيار ${cellText(columns[0]!, columns[0]!.value(row))}`}
                          checked={picked.has(key)}
                          onChange={() => toggle(key)}
                          className="size-4 accent-tw"
                        />
                      </td>
                    ) : null}
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3 whitespace-nowrap">
                        {c.render ? c.render(row) : cellText(c, c.value(row))}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-tw-ink-2">مفيش نتائج للبحث ده</p>
      )}
    </div>
  );
}

const CAIRO_TIME = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

/** "2026-11-10 10:30" in Cairo: a time column that sorts and exports in time order (written day first, it would not). */
export const cairoDateTime = (iso: string) => CAIRO_TIME.format(new Date(iso));
