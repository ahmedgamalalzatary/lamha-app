'use client';

import type { ReportPeriod } from '@tawsela/shared';
import { FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { Button, ErrorLine } from '@/components/ui';
import { buildWorkbook, excelFileName, saveFile } from '../excel';
import type { ReportColumn } from './ReportTable';

/** "تصدير Excel" (D0): the report's rows as an .xlsx named after the report and its days. */
export function ExportButton<T>({ title, period, columns, rows }: { title: string; period: ReportPeriod; columns: ReportColumn<T>[]; rows: T[] }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      saveFile(await buildWorkbook({ sheet: title, columns, rows }), excelFileName(title, period));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-col items-start gap-1">
      <Button tone="soft" loading={busy} disabled={!rows.length} onClick={() => void run()}>
        <FileSpreadsheet className="size-4" aria-hidden />
        تصدير Excel
      </Button>
      {failed ? <ErrorLine>تعذر تجهيز الملف، حاول مرة أخرى</ErrorLine> : null}
    </div>
  );
}
