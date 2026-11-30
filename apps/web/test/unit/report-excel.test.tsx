import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ExcelJS from 'exceljs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExportButton } from '@/features/reports/components/ExportButton';
import type { ReportColumn } from '@/features/reports/components/ReportTable';
import { buildWorkbook, excelFileName } from '@/features/reports/excel';

interface Row {
  name: string;
  orders: number;
  sales: number | null;
}

const COLUMNS: ReportColumn<Row>[] = [
  { key: 'name', label: 'المورد', value: (r) => r.name },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (r) => r.orders },
  { key: 'sales', label: 'المبيعات', kind: 'money', value: (r) => r.sales },
];

const ROWS: Row[] = [
  { name: 'مطعم الأمل', orders: 12, sales: 1500.25 },
  { name: 'صيدلية النور', orders: 3, sales: null },
];

async function read(data: ArrayBuffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data);
  return book.worksheets[0]!;
}

describe('buildWorkbook (D0: "تصدير Excel")', () => {
  it('writes one right-to-left sheet with the Arabic headers first', async () => {
    const sheet = await read(await buildWorkbook({ sheet: 'الإيرادات', columns: COLUMNS, rows: ROWS }));
    expect(sheet.name).toBe('الإيرادات');
    expect(sheet.views[0]?.rightToLeft).toBe(true);
    expect(sheet.getRow(1).values).toEqual([undefined, 'المورد', 'الطلبات', 'المبيعات']);
    expect(sheet.rowCount).toBe(3);
  });

  it('keeps numbers as numbers (money with two decimals) and leaves an empty value empty', async () => {
    const sheet = await read(await buildWorkbook({ sheet: 'الإيرادات', columns: COLUMNS, rows: ROWS }));
    const row = sheet.getRow(2);
    expect(row.getCell(1).value).toBe('مطعم الأمل');
    expect(row.getCell(2).value).toBe(12);
    expect(row.getCell(2).type).toBe(ExcelJS.ValueType.Number);
    expect(row.getCell(3).value).toBe(1500.25);
    expect(row.getCell(3).numFmt).toBe('0.00');
    expect(sheet.getRow(3).getCell(3).value).toBeNull();
  });

  it('cuts a sheet name to what Excel allows and drops the characters it refuses', async () => {
    const sheet = await read(await buildWorkbook({ sheet: 'العملاء/الطلبات: [تقرير] طويل جداً جداً جداً', columns: COLUMNS, rows: [] }));
    expect(sheet.name).toBe('العملاء الطلبات تقرير طويل جداً');
    expect(sheet.name.length).toBeLessThanOrEqual(31);
  });
});

describe('excelFileName', () => {
  it('names the file after the report and its days', () => {
    expect(excelFileName('تقرير الإيرادات', { from: '2026-11-01', to: '2026-11-30' })).toBe('تقرير الإيرادات 2026-11-01 إلى 2026-11-30.xlsx');
    expect(excelFileName('تقرير الإيرادات', { from: '2026-11-30', to: '2026-11-30' })).toBe('تقرير الإيرادات 2026-11-30.xlsx');
  });
});

describe('ExportButton (D0)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('downloads the rows shown as an .xlsx named after the report and its days', async () => {
    const user = userEvent.setup();
    const blobs: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => {
      blobs.push(b);
      return 'blob:report';
    });
    URL.revokeObjectURL = vi.fn();
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      names.push(this.download);
    });

    render(<ExportButton title="تقرير الإيرادات" period={{ from: '2026-11-01', to: '2026-11-30' }} columns={COLUMNS} rows={ROWS} />);
    await user.click(screen.getByRole('button', { name: 'تصدير Excel' }));

    await waitFor(() => expect(names).toEqual(['تقرير الإيرادات 2026-11-01 إلى 2026-11-30.xlsx']));
    expect(blobs[0]?.type).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const sheet = await read(await blobs[0]!.arrayBuffer());
    expect(sheet.rowCount).toBe(3);
    await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:report'));
  });

  it('cannot export an empty report', () => {
    render(<ExportButton title="تقرير الإيرادات" period={{ from: '2026-11-01', to: '2026-11-30' }} columns={COLUMNS} rows={[]} />);
    expect(screen.getByRole('button', { name: 'تصدير Excel' })).toBeDisabled();
  });
});
