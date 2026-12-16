import type { StoreFileCell, StoreFileSheet } from '@tawsela/shared';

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

/**
 * An .xlsx back to its sheets, each cell as the text or number the person sees: a formula gives its
 * result, a link its text, rich text its words, and a time Excel made of "9:00" gives "09:00".
 */
export async function readWorkbook(data: ArrayBuffer): Promise<StoreFileSheet[]> {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(data);
  return book.worksheets.map((ws) => {
    const rows: StoreFileCell[][] = [];
    ws.eachRow({ includeEmpty: true }, (row) => {
      const values = Array.isArray(row.values) ? row.values.slice(1) : [];
      rows.push(values.map(cellOf));
    });
    const [header = [], ...body] = rows;
    return { name: ws.name, columns: header.map((h) => (h === null ? '' : String(h))), rows: body };
  });
}

function cellOf(value: unknown): StoreFileCell {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'نعم' : 'لا';
  if (value instanceof Date) {
    // A time alone is a date on 1899-12-30 in Excel; anything else keeps its day.
    const iso = value.toISOString();
    return iso.startsWith('1899-12-30') ? iso.slice(11, 16) : iso.slice(0, 10);
  }
  if (typeof value === 'object') {
    const v = value as { result?: unknown; text?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if ('result' in v) return cellOf(v.result);
    if (v.richText) return v.richText.map((r) => r.text).join('');
    if (typeof v.text === 'string') return v.text;
    if (v.hyperlink) return v.hyperlink;
  }
  return String(value);
}
