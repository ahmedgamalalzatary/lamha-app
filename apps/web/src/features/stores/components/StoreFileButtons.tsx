'use client';

import {
  cairoDay,
  parseStoreCsv,
  readStoreFile,
  STORE_FILE_BODY_MAX,
  storeFileBodyBytes,
  type StoreFileChanges,
  type StoreFileDiff,
  type StoreFilePreview,
  type StoreFileProblem,
  type StoreSnapshot,
  storeFileCsv,
  storeFileSheets,
} from '@tawsela/shared';
import { Download, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { api } from '@/core/api/client';
import { ApiRequestError } from '@/core/api/create-api';
import { errorMessage } from '@/core/api/error-message';
import { Button, Dialog, ErrorLine } from '@/components/ui';
import { saveFile } from '@/features/reports/excel';
import { CSV_TYPE, readWorkbook, storeWorkbook } from '../store-file';

type Format = 'xlsx' | 'csv';

/** Where the upload is: a file read with problems, a preview to confirm, saving, or saved. */
type Step =
  | { kind: 'problems'; problems: StoreFileProblem[] }
  | { kind: 'preview'; preview: StoreFilePreview; snapshot: StoreSnapshot }
  | { kind: 'saving'; preview: StoreFilePreview; snapshot: StoreSnapshot }
  | { kind: 'saved'; diff: StoreFileDiff };

/**
 * تحميل ورفع بيانات المتجر (item 16): the store's whole data as an Excel file (a sheet each for the
 * store, cuisines, categories, products, choices and ingredients) or one CSV; and a file back, read in
 * the browser, previewed ("سيتم: X إضافة، X تعديل، X حذف") and saved whole after a yes.
 */
export function StoreFileButtons({ storeId, storeName, canImport }: { storeId: number; storeName: string; canImport: boolean }) {
  const [busy, setBusy] = useState<Format | 'upload' | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [step, setStep] = useState<Step | null>(null);
  const picker = useRef<HTMLInputElement>(null);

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

  const upload = async (file: File) => {
    setBusy('upload');
    setError(null);
    try {
      const csv = file.name.toLowerCase().endsWith('.csv');
      let sheets;
      try {
        sheets = csv ? parseStoreCsv(await file.text()) : await readWorkbook(await file.arrayBuffer());
      } catch (err) {
        setStep({ kind: 'problems', problems: [{ sheet: file.name, row: null, message: err instanceof Error && csv ? err.message : 'الملف مش Excel أو CSV نقدر نقراه' }] });
        return;
      }
      const { snapshot, problems } = readStoreFile(sheets);
      if (!snapshot) {
        setStep({ kind: 'problems', problems });
        return;
      }
      // The server takes 20 MB: say so here instead of sending a file it refuses.
      const bytes = storeFileBodyBytes(snapshot);
      if (bytes > STORE_FILE_BODY_MAX) {
        const mb = (n: number) => (n / 1024 / 1024).toLocaleString('ar-EG', { maximumFractionDigits: 1 });
        const message = `الملف كبير: ${mb(bytes)} ميجا، والحد ${mb(STORE_FILE_BODY_MAX)} ميجا. قلّل المنتجات أو الوصف فيه`;
        setStep({ kind: 'problems', problems: [{ sheet: file.name, row: null, message }] });
        return;
      }
      const preview = await api.request<StoreFilePreview>(`/admin/stores/${storeId}/import/preview`, { method: 'POST', body: { snapshot } });
      setStep(preview.problems.length ? { kind: 'problems', problems: preview.problems } : { kind: 'preview', preview, snapshot });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(null);
    }
  };

  const save = async (preview: StoreFilePreview, snapshot: StoreSnapshot) => {
    setStep({ kind: 'saving', preview, snapshot });
    setError(null);
    try {
      const { diff } = await api.request<{ diff: StoreFileDiff }>(`/admin/stores/${storeId}/import`, { method: 'POST', body: { snapshot, hash: preview.hash } });
      setStep({ kind: 'saved', diff });
    } catch (err) {
      const problems = err instanceof ApiRequestError ? (err.body as { problems?: StoreFileProblem[] } | undefined)?.problems : undefined;
      if (problems?.length) setStep({ kind: 'problems', problems });
      else {
        setError(err);
        setStep({ kind: 'preview', preview, snapshot });
      }
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap justify-end gap-2">
        <Button tone="soft" className="h-9 px-4" loading={busy === 'xlsx'} disabled={busy !== null} onClick={() => void download('xlsx')}>
          <Download className="size-4" aria-hidden />
          تحميل Excel
        </Button>
        <Button tone="soft" className="h-9 px-4" loading={busy === 'csv'} disabled={busy !== null} onClick={() => void download('csv')}>
          <Download className="size-4" aria-hidden />
          تحميل CSV
        </Button>
        {canImport ? (
          <>
            <Button tone="soft" className="h-9 px-4" loading={busy === 'upload'} disabled={busy !== null} onClick={() => picker.current?.click()}>
              <Upload className="size-4" aria-hidden />
              رفع ملف
            </Button>
            <input
              ref={picker}
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
              aria-label="ملف بيانات المتجر"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void upload(file);
              }}
            />
          </>
        ) : null}
      </div>
      {error && !step ? <ErrorLine>{errorMessage(error)}</ErrorLine> : null}

      {step?.kind === 'problems' ? (
        <Dialog title="الملف فيه أخطاء" onClose={() => setStep(null)} wide>
          <p className="text-sm text-tw-ink-2">متحفظش حاجة. صلّح الصفوف دي في الملف وارفعه تاني:</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {step.problems.map((p, i) => (
              <li key={i} className="rounded-lg bg-tw-50 px-3 py-2">
                <span className="font-semibold">
                  {p.sheet}
                  {p.row !== null ? `، صف ${p.row}` : ''}:
                </span>{' '}
                {p.message}
              </li>
            ))}
          </ul>
          <Button onClick={() => setStep(null)}>إغلاق</Button>
        </Dialog>
      ) : null}

      {step?.kind === 'preview' || step?.kind === 'saving' ? (
        <Dialog title="رفع ملف بيانات المتجر" onClose={() => step.kind === 'preview' && setStep(null)} wide>
          <PreviewBody diff={step.preview.diff} />
          {error ? <ErrorLine>{errorMessage(error)}</ErrorLine> : null}
          {step.preview.diff.adds + step.preview.diff.changes + step.preview.diff.deletes === 0 ? (
            <Button onClick={() => setStep(null)}>إغلاق</Button>
          ) : (
            <div className="flex gap-3">
              <Button className="flex-1" loading={step.kind === 'saving'} onClick={() => void save(step.preview, step.snapshot)}>
                نعم
              </Button>
              <Button tone="soft" className="flex-1" disabled={step.kind === 'saving'} onClick={() => setStep(null)}>
                لا
              </Button>
            </div>
          )}
        </Dialog>
      ) : null}

      {step?.kind === 'saved' ? (
        <Dialog title="تم الاستبدال" onClose={() => window.location.reload()}>
          <p className="text-sm">
            اتحفظ الملف: {step.diff.adds} إضافة، {step.diff.changes} تعديل، {step.diff.deletes} حذف.
          </p>
          <Button onClick={() => window.location.reload()}>تمام</Button>
        </Dialog>
      ) : null}
    </div>
  );
}

function PreviewBody({ diff }: { diff: StoreFileDiff }) {
  if (diff.adds + diff.changes + diff.deletes === 0) return <p className="text-sm">الملف زي بيانات المتجر الحالية بالظبط، مفيش حاجة تتغير.</p>;
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-base font-semibold">
        سيتم: {diff.adds} إضافة، {diff.changes} تعديل، {diff.deletes} حذف. هل تريد الاستبدال؟
      </p>
      {diff.store.length || diff.cuisines ? (
        <p>
          <span className="font-semibold">بيانات المتجر: </span>
          {[...diff.store, ...(diff.cuisines ? ['أنواع الأكل'] : [])].join('، ')}
        </p>
      ) : null}
      <Changes title="الأقسام" changes={diff.categories} />
      <Changes title="المنتجات" changes={diff.products} />
    </div>
  );
}

function Changes({ title, changes }: { title: string; changes: StoreFileChanges }) {
  const parts = [
    { label: 'إضافة', names: changes.adds, tone: 'text-tw-ok' },
    { label: 'تعديل', names: changes.changes, tone: 'text-tw-ink' },
    { label: 'حذف', names: changes.deletes, tone: 'text-tw-danger' },
  ].filter((p) => p.names.length);
  if (!parts.length) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="font-semibold">{title}</span>
      {parts.map((p) => (
        <p key={p.label} className={p.tone}>
          {p.label} ({p.names.length}): {p.names.slice(0, 30).join('، ')}
          {p.names.length > 30 ? ` و${p.names.length - 30} كمان` : ''}
        </p>
      ))}
    </div>
  );
}
