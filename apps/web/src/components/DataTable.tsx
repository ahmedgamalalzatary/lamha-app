'use client';

import { formatMoney } from '@tawsela/shared';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { type ReactNode, useMemo, useState } from 'react';
import { pageOf } from '@/features/reports/paging';

export type CellValue = string | number | null;
type Key = string | number;

/** One column of a dashboard table. */
export interface Column<T> {
  key: string;
  /** The header; an empty one (a buttons column) shows nothing. */
  label: string;
  /** text by default; number and money sort as numbers. */
  kind?: 'text' | 'number' | 'money';
  /** What the column sorts by, and shows when there is no `render`. Without it (a buttons column) the header does not sort. */
  value?: (row: T) => CellValue;
  /** How the cell looks, when not just its value. */
  render?: (row: T) => ReactNode;
  /** Long text (a message, a note): wraps instead of widening the table. */
  wrap?: boolean;
}

/** A value as the page shows it: money with two decimals, nothing as a dash. */
export function cellText(column: Pick<Column<unknown>, 'kind'>, value: CellValue): string {
  if (value === null || value === '') return '—';
  if (column.kind === 'money' && typeof value === 'number') return formatMoney(value);
  return String(value);
}

export type Sort = { key: string; dir: 'asc' | 'desc' } | null;

/** A header click: first up, then down, then back to the order the rows came in. */
export const nextSort = (sort: Sort, key: string): Sort => {
  if (sort?.key !== key) return { key, dir: 'asc' };
  return sort.dir === 'asc' ? { key, dir: 'desc' } : null;
};

/** A sortable header's button: the label, and ↑, ↓ or a faint ⇅ for no order. */
export function SortButton({ label, dir, quiet, onClick }: { label: ReactNode; dir?: 'asc' | 'desc'; /** No ⇅ until it sorts: a table of many columns has no room. */ quiet?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="group inline-flex items-center gap-1.5">
      {label}
      {dir === 'asc' ? (
        <ArrowUp className="size-3.5" aria-hidden />
      ) : dir === 'desc' ? (
        <ArrowDown className="size-3.5" aria-hidden />
      ) : quiet ? null : (
        <ChevronsUpDown className="size-3.5 opacity-50 group-hover:opacity-100" aria-hidden />
      )}
    </button>
  );
}

export const ariaSort = (dir?: 'asc' | 'desc') => (dir ? (dir === 'asc' ? 'ascending' : 'descending') : undefined);

export function compare(a: CellValue, b: CellValue, dir: 'asc' | 'desc'): number {
  // Empty values stay last both ways.
  if (a === null || a === '') return b === null || b === '' ? 0 : 1;
  if (b === null || b === '') return -1;
  const order = typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b), 'ar', { numeric: true });
  return dir === 'asc' ? order : -order;
}

/**
 * Every table of the dashboard (contract §11: an orange header row, rows on thin lines). Each header
 * with a value sorts on click: up, down, then the original order. With `onSelectedChange`, a
 * selection box comes first (on the right in RTL), with "اختيار الكل" for the rows given. On a narrow
 * screen the table scrolls sideways inside its frame, not the page.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  label,
  labelledBy,
  rowClassName,
  rowLabel,
  selected,
  onSelectedChange,
  pageSize,
  dense = false,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => Key;
  /** The table's name, for screen readers. */
  label?: string;
  labelledBy?: string;
  rowClassName?: (row: T) => string;
  /** A row's name for screen readers, when its cells alone do not say it (a bar instead of words). */
  rowLabel?: (row: T) => string;
  selected?: Key[];
  onSelectedChange?: (keys: Key[]) => void;
  /** B2: this many rows a page, after sorting, with the pages under the table; all rows without it. */
  pageSize?: number;
  /** Many columns: smaller text, tighter cells, everything centred. */
  dense?: boolean;
}) {
  const pad = dense ? 'px-1.5 py-2.5 text-center align-middle' : 'px-4 py-3';
  const [sort, setSort] = useState<Sort>(null);
  const [page, setPage] = useState(1);
  const shown = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key);
    const by = column?.value;
    return by && sort ? [...rows].sort((a, b) => compare(by(a), by(b), sort.dir)) : rows;
  }, [rows, columns, sort]);

  const picking = !!onSelectedChange;
  const picked = new Set(selected ?? []);
  const keys = rows.map(rowKey);
  const allPicked = keys.length > 0 && keys.every((k) => picked.has(k));
  const toggleAll = () => {
    const rest = (selected ?? []).filter((k) => !keys.includes(k));
    onSelectedChange?.(allPicked ? rest : [...rest, ...keys]);
  };
  const toggle = (key: Key) => onSelectedChange?.(picked.has(key) ? (selected ?? []).filter((k) => k !== key) : [...(selected ?? []), key]);
  const first = columns[0];
  const paged = pageSize ? pageOf(shown, page, pageSize) : { rows: shown, page: 1, pages: 1 };

  return (
    <>
      <div className="w-full overflow-x-auto rounded-xl border border-tw-line">
        <table aria-label={label} aria-labelledby={labelledBy} className={`w-full text-start ${dense ? 'text-xs' : 'text-sm'}`}>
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
                  <th key={c.key} aria-sort={ariaSort(dir)} className={`${dense ? 'px-1.5 py-2.5 text-center' : 'px-4 py-3 text-start'} font-semibold whitespace-nowrap`}>
                    {c.value ? <SortButton label={c.label} dir={dir} quiet={dense} onClick={() => setSort((s) => nextSort(s, c.key))} /> : c.label}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {paged.rows.map((row) => {
              const key = rowKey(row);
              return (
                <tr key={key} aria-label={rowLabel?.(row)} className={`border-t border-tw-line ${rowClassName?.(row) ?? ''}`}>
                  {picking && first ? (
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        aria-label={`اختيار ${cellText(first, first.value?.(row) ?? null)}`}
                        checked={picked.has(key)}
                        onChange={() => toggle(key)}
                        className="size-4 accent-tw"
                      />
                    </td>
                  ) : null}
                  {columns.map((c) => (
                    <td key={c.key} className={`${pad} ${c.wrap ? 'max-w-md min-w-48 whitespace-pre-wrap' : 'whitespace-nowrap'}`}>
                      {c.render ? c.render(row) : cellText(c, c.value?.(row) ?? null)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {paged.pages > 1 ? <Pager page={paged.page} pages={paged.pages} onPage={setPage} /> : null}
    </>
  );
}

function Pager({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <nav aria-label="صفحات الجدول" className="flex flex-wrap items-center justify-center gap-1">
      <button type="button" disabled={page === 1} onClick={() => onPage(page - 1)} className="h-9 rounded-full px-3 text-sm font-semibold text-tw-700 disabled:opacity-40">
        السابق
      </button>
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          aria-current={n === page ? 'page' : undefined}
          onClick={() => onPage(n)}
          className={`grid size-9 place-items-center rounded-full text-sm font-semibold ${n === page ? 'bg-tw text-white' : 'text-tw-ink-2 hover:bg-tw-50'}`}
        >
          {n}
        </button>
      ))}
      <button type="button" disabled={page === pages} onClick={() => onPage(page + 1)} className="h-9 rounded-full px-3 text-sm font-semibold text-tw-700 disabled:opacity-40">
        التالي
      </button>
    </nav>
  );
}
