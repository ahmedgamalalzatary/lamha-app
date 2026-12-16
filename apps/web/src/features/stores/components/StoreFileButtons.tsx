'use client';

import { cairoDay, type StoreSnapshot, storeFileCsv, storeFileSheets } from '@tawsela/shared';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine } from '@/components/ui';
import { saveFile } from '@/features/reports/excel';
import { CSV_TYPE, storeWorkbook } from '../store-file';

type Format = 'xlsx' | 'csv';

/**
 * تحميل بيانات المتجر (item 16): the store's whole data as an Excel file (a sheet each for the store,
 * cuisines, categories, products, choices and ingredients) or one CSV, to edit and upload again.
 */
export function StoreFileButtons({ storeId, storeName }: { storeId: number; storeName: string }) {
  const [busy, setBusy] = useState<Format | null>(null);
  const [error, setError] = useState<unknown>(null);

  const download = async (format: Format) => {
    setBusy(format);
    setError(null);
    try {
      const sheets = storeFileSheets(await api.request<StoreSnapshot>(`/admin/stores/${storeId}/snapshot`));
      const name = `بيانات ${storeName} ${cairoDay(new Date())}.${format}`;
      if (format === 'xlsx') saveFile(await storeWorkbook(sheets), name);
      else saveFile(storeFileCsv(sheets), name, CSV_TYPE);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex gap-2">
        <Button tone="soft" className="h-9 px-4" loading={busy === 'xlsx'} disabled={busy !== null} onClick={() => void download('xlsx')}>
          <Download className="size-4" aria-hidden />
          تحميل Excel
        </Button>
        <Button tone="soft" className="h-9 px-4" loading={busy === 'csv'} disabled={busy !== null} onClick={() => void download('csv')}>
          <Download className="size-4" aria-hidden />
          تحميل CSV
        </Button>
      </div>
      {error ? <ErrorLine>{errorMessage(error)}</ErrorLine> : null}
    </div>
  );
}
