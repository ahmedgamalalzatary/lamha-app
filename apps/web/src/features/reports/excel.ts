import type { ReportPeriod } from '@tawsela/shared';
import type { ReportColumn } from './components/ReportTable';

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Excel refuses \ / ? * [ ] : in a sheet's name and cuts it at 31 characters. */
const sheetName = (name: string) =>
  name
    .replace(/[\\/?*[\]:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 31)
    .trim() || 'Sheet1';

/**
 * D0 "تصدير Excel": one right-to-left sheet, the Arabic headers in bold on the first row, numbers kept
 * as numbers (money with two decimals) and an empty value left empty. exceljs loads only on export.
 */
export async function buildWorkbook<T>({ sheet, columns, rows }: { sheet: string; columns: ReportColumn<T>[]; rows: T[] }): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const ws = book.addWorksheet(sheetName(sheet), { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
  ws.columns = columns.map((c) => ({
    header: c.label,
    key: c.key,
    width: Math.max(12, c.label.length + 4),
    style: c.kind === 'money' ? { numFmt: '0.00' } : {},
  }));
  ws.getRow(1).font = { bold: true };
  for (const row of rows) {
    ws.addRow(Object.fromEntries(columns.map((c) => [c.key, c.value(row)])));
  }
  return (await book.xlsx.writeBuffer()) as ArrayBuffer;
}

/** "تقرير الإيرادات 2026-11-01 إلى 2026-11-30.xlsx"; one day is written once. */
export function excelFileName(title: string, period: ReportPeriod): string {
  const days = period.from === period.to ? period.from : `${period.from} إلى ${period.to}`;
  return `${title} ${days}.xlsx`;
}

/** Hands the browser the file to save (an .xlsx unless another type is given). */
export function saveFile(data: ArrayBuffer | string, name: string, type = XLSX_TYPE) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
