import { describe, expect, it } from 'vitest';
import { pageOf } from '@/features/reports/paging';

describe("a report table's pages (B2)", () => {
  const rows = Array.from({ length: 23 }, (_, i) => i + 1);

  it('cuts the rows into pages of the given size and counts the pages', () => {
    expect(pageOf(rows, 1, 10)).toEqual({ rows: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], page: 1, pages: 3 });
    expect(pageOf(rows, 3, 10)).toEqual({ rows: [21, 22, 23], page: 3, pages: 3 });
  });

  it('keeps the page within the pages there are (after a filter shrinks them)', () => {
    expect(pageOf(rows, 9, 10).page).toBe(3);
    expect(pageOf(rows, 0, 10).page).toBe(1);
    expect(pageOf([], 2, 10)).toEqual({ rows: [], page: 1, pages: 1 });
  });
});
