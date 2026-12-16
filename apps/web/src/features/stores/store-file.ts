import type { StoreFileSheet } from '@tawsela/shared';

/**
 * تحميل بيانات المتجر (item 16): the sheets as an .xlsx, each right to left with its Arabic headers in
 * bold. Text stays text (never a formula); exceljs loads only on download.
 */
export async function storeWorkbook(sheets: StoreFileSheet[]): Promise<ArrayBuffer> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  for (const s of sheets) {
    const ws = book.addWorksheet(s.name, { views: [{ rightToLeft: true, state: 'frozen', ySplit: 1 }] });
    ws.columns = s.columns.map((header) => ({ header, width: Math.max(12, header.length + 4) }));
    ws.getRow(1).font = { bold: true };
    for (const row of s.rows) ws.addRow(row.map((v) => v ?? undefined));
  }
  return (await book.xlsx.writeBuffer()) as ArrayBuffer;
}

export const CSV_TYPE = 'text/csv;charset=utf-8';
