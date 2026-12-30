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
  type StoreImportStatus,
  type StoreSnapshot,
  storeFileCsv,
  storeFileSheets,
} from '@tawsela/shared';
import { Download, Upload } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/core/api/client';
import { ApiRequestError } from '@/core/api/create-api';
import { errorMessage } from '@/core/api/error-message';
import { Button, Dialog, ErrorLine } from '@/components/ui';
import { saveFile } from '@/features/reports/excel';
import { CSV_TYPE, readWorkbook, storeWorkbook } from '../store-file';

type Format = 'xlsx' | 'csv';

interface PreviewedFile {
  preview: StoreFilePreview;
  snapshot: StoreSnapshot;
}

/** The window that is open: a file read with problems, a preview to confirm, the progress of a save, or saved. */
type Step =
  | { kind: 'problems'; problems: StoreFileProblem[] }
  | ({ kind: 'preview' } & PreviewedFile)
  /** `file` is null for a save this page did not start. */
  | { kind: 'saving'; file: PreviewedFile | null }
  | { kind: 'saved'; diff: StoreFileDiff; skipped: StoreFileProblem[] };

const isRunning = (s: StoreImportStatus) => s.state === 'photos' || s.state === 'saving';
/** Problems shown in a window; a file can have thousands. */
const SHOWN = 300;

/**
 * تحميل ورفع بيانات المتجر (item 16): the store's whole data as an Excel file (a sheet each for the
 * store, cuisines, categories, products, choices and ingredients) or one CSV; and a file back, read in
 * the browser, previewed ("سيتم: X إضافة، X تعديل، X حذف") and saved whole after a yes. The server saves
 * it in the background (a market's photos take minutes): the window shows how far it is, and may be closed.
 */
export function StoreFileButtons({ storeId, storeName, canImport }: { storeId: number; storeName: string; canImport: boolean }) {
  const [busy, setBusy] = useState<Format | 'upload' | 'save' | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The save the server is doing now. */
  const [importing, setImporting] = useState<StoreImportStatus | null>(null);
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
      setError(errorMessage(err));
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
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const save = async (preview: StoreFilePreview, snapshot: StoreSnapshot) => {
    setBusy('save');
    setError(null);
    try {
      const status = await api.request<StoreImportStatus>(`/admin/stores/${storeId}/import`, { method: 'POST', body: { snapshot, hash: preview.hash } });
      setStep({ kind: 'saving', file: { preview, snapshot } });
      setImporting(status);
    } catch (err) {
      const problems = err instanceof ApiRequestError ? (err.body as { problems?: StoreFileProblem[] } | undefined)?.problems : undefined;
      if (problems?.length) setStep({ kind: 'problems', problems });
      else setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // An upload still being saved when the page opens (it was closed or reloaded meanwhile) is followed again.
  useEffect(() => {
    if (!canImport) return;
    let gone = false;
    api
      .request<StoreImportStatus>(`/admin/stores/${storeId}/import`)
      .then((status) => {
        if (!gone && isRunning(status)) setImporting((now) => now ?? status);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [storeId, canImport]);

  const following = importing !== null;
  useEffect(() => {
    if (!following) return;
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const stop = (message: string) => {
      setImporting(null);
      setError(message);
      // Back to the preview, to press نعم again: the photos already downloaded are not downloaded twice.
      setStep((now) => (now?.kind === 'saving' && now.file ? { kind: 'preview', ...now.file } : null));
    };
    const ask = async () => {
      try {
        const status = await api.request<StoreImportStatus>(`/admin/stores/${storeId}/import`);
        if (gone) return;
        if (status.state === 'saved') {
          setImporting(null);
          setStep({ kind: 'saved', diff: status.diff!, skipped: status.skipped });
          return;
        }
        if (status.state === 'failed') {
          if (status.problems.length) {
            setImporting(null);
            setStep({ kind: 'problems', problems: status.problems });
          } else stop(errorMessage(new ApiRequestError(500, 'import failed', status.code ?? undefined)));
          return;
        }
        if (status.state === 'none') {
          stop('الرفع اتقطع (السيرفر اشتغل من جديد) ومتحفظش حاجة. جرّب تاني، والصور اللي اتحملت مش هتتحمل من الأول');
          return;
        }
        setImporting(status);
      } catch (err) {
        if (gone) return;
        // No answer for a moment (the network, a deploy) does not end the upload: ask again.
        if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500 && err.status !== 429) {
          stop(errorMessage(err));
          return;
        }
      }
      timer = setTimeout(() => void ask(), 2000);
    };
    timer = setTimeout(() => void ask(), 1000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [following, storeId]);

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
            {importing ? (
              <Button tone="soft" className="h-9 px-4" onClick={() => setStep((now) => now ?? { kind: 'saving', file: null })}>
                <Upload className="size-4" aria-hidden />
                جاري الرفع {percent(importing)}
              </Button>
            ) : (
              <Button tone="soft" className="h-9 px-4" loading={busy === 'upload'} disabled={busy !== null} onClick={() => picker.current?.click()}>
                <Upload className="size-4" aria-hidden />
                رفع ملف
              </Button>
            )}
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
      {error && !step ? <ErrorLine>{error}</ErrorLine> : null}

      {step?.kind === 'problems' ? (
        <Dialog title="الملف فيه أخطاء" onClose={() => setStep(null)} wide>
          <p className="text-sm text-tw-ink-2">متحفظش حاجة. صلّح الصفوف دي في الملف وارفعه تاني:</p>
          <Problems problems={step.problems} />
          <Button onClick={() => setStep(null)}>إغلاق</Button>
        </Dialog>
      ) : null}

      {step?.kind === 'preview' ? (
        <Dialog title="رفع ملف بيانات المتجر" onClose={() => busy !== 'save' && setStep(null)} wide>
          <PreviewBody diff={step.preview.diff} />
          {error ? <ErrorLine>{error}</ErrorLine> : null}
          {step.preview.diff.adds + step.preview.diff.changes + step.preview.diff.deletes === 0 ? (
            <Button onClick={() => setStep(null)}>إغلاق</Button>
          ) : (
            <div className="flex gap-3">
              <Button className="flex-1" loading={busy === 'save'} onClick={() => void save(step.preview, step.snapshot)}>
                نعم
              </Button>
              <Button tone="soft" className="flex-1" disabled={busy === 'save'} onClick={() => setStep(null)}>
                لا
              </Button>
            </div>
          )}
        </Dialog>
      ) : null}

      {step?.kind === 'saving' && importing ? (
        <Dialog title="جاري حفظ الملف" onClose={() => setStep(null)}>
          <p className="text-sm" role="status">
            {importing.state === 'saving'
              ? 'الصور خلصت، بيتحفظ المتجر والمنتجات...'
              : importing.photosTotal
                ? `بيحمّل الصور: ${importing.photosDone} من ${importing.photosTotal}`
                : 'بيراجع الملف...'}
          </p>
          <progress className="h-2 w-full" max={importing.photosTotal || 1} value={importing.photosDone} aria-label="الصور اللي اتحملت" />
          <p className="text-sm text-tw-ink-2">تقدر تقفل الشباك ده أو الصفحة، والحفظ هيكمّل على السيرفر.</p>
          <Button tone="soft" onClick={() => setStep(null)}>
            إغلاق
          </Button>
        </Dialog>
      ) : null}

      {step?.kind === 'saved' ? (
        <Dialog title="تم الاستبدال" onClose={() => window.location.reload()} wide={step.skipped.length > 0}>
          <p className="text-sm">
            اتحفظ الملف: {step.diff.adds} إضافة، {step.diff.changes} تعديل، {step.diff.deletes} حذف.
          </p>
          {step.skipped.length ? (
            <>
              <p className="text-sm text-tw-ink-2">الصور دي متحملتش (الرابط مش شغال)، والباقي اتحفظ من غيرها: {step.skipped.length}</p>
              <Problems problems={step.skipped} />
              <Button tone="soft" onClick={() => saveFile(problemsCsv(step.skipped), `صور متحملتش ${storeName} ${cairoDay(new Date())}.csv`, CSV_TYPE)}>
                <Download className="size-4" aria-hidden />
                تحميل القائمة CSV
              </Button>
            </>
          ) : null}
          <Button onClick={() => window.location.reload()}>تمام</Button>
        </Dialog>
      ) : null}
    </div>
  );
}

const percent = (s: StoreImportStatus) => (s.photosTotal ? `${Math.floor((s.photosDone / s.photosTotal) * 100)}%` : '');

/** The list as a file, by sheet and row, to fix the links from. */
const problemsCsv = (problems: StoreFileProblem[]) =>
  storeFileCsv([...new Set(problems.map((p) => p.sheet))].map((name) => ({ name, columns: ['الصف', 'المشكلة'], rows: problems.filter((p) => p.sheet === name).map((p) => [p.row, p.message]) })));

function Problems({ problems }: { problems: StoreFileProblem[] }) {
  return (
    <ul className="flex max-h-[50vh] flex-col gap-1.5 overflow-y-auto text-sm">
      {problems.slice(0, SHOWN).map((p, i) => (
        <li key={i} className="rounded-lg bg-tw-50 px-3 py-2 break-words">
          <span className="font-semibold">
            {p.sheet}
            {p.row !== null ? `، صف ${p.row}` : ''}:
          </span>{' '}
          {p.message}
        </li>
      ))}
      {problems.length > SHOWN ? <li className="px-3 py-2 text-tw-ink-2">و{problems.length - SHOWN} كمان</li> : null}
    </ul>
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
