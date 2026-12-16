'use client';

import { DRIVER_DOCUMENT_KINDS, DRIVER_DOCUMENT_LABELS, type DriverAccount, type DriverDocument, type DriverDocumentKind } from '@tawsela/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { api, mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Button, ConfirmDialog, Dialog, ErrorLine, LoadState } from '@/components/ui';

const key = (id: number) => ['admin', 'drivers', id, 'documents'] as const;

/**
 * المستندات (item 14): the ID card's and the licence's two sides, private photos opened through short
 * links. Anyone with the read key sees them; the manage key uploads, replaces and deletes. Not needed
 * to work: the list only flags the missing ones.
 */
export function DriverDocumentsDialog({ driver, canManage, onClose }: { driver: DriverAccount; canManage: boolean; onClose: () => void }) {
  const client = useQueryClient();
  const docs = useQuery({ queryKey: key(driver.id), queryFn: () => api.request<DriverDocument[]>(`/admin/drivers/${driver.id}/documents`) });
  const [zoom, setZoom] = useState<DriverDocument | null>(null);
  const [removing, setRemoving] = useState<DriverDocumentKind | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: key(driver.id) });
    void client.invalidateQueries({ queryKey: ['admin', 'drivers'] });
  };
  const upload = useMutation({
    mutationFn: ({ kind, file }: { kind: DriverDocumentKind; file: File }) => {
      const form = new FormData();
      form.append('image', file);
      return api.request<DriverDocument>(`/admin/drivers/${driver.id}/documents/${kind}`, { method: 'PUT', body: form });
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (kind: DriverDocumentKind) => api.request<void>(`/admin/drivers/${driver.id}/documents/${kind}`, { method: 'DELETE' }),
    onSuccess: () => {
      setRemoving(null);
      refresh();
    },
  });
  const name = `${driver.firstName} ${driver.lastName}`.trim();

  return (
    <>
      <Dialog title={`مستندات ${name}`} onClose={onClose} wide>
        <p className="text-sm text-tw-ink-2">للسجلات بس، ومش شرط عشان يشتغل. الصور خاصة: بتفتح للإدارة بس.</p>
        {docs.isPending || docs.isError ? (
          <LoadState error={docs.isError ? errorMessage(docs.error) : undefined} onRetry={() => void docs.refetch()} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {DRIVER_DOCUMENT_KINDS.map((kind) => (
              <Slot
                key={kind}
                kind={kind}
                doc={docs.data.find((d) => d.kind === kind)}
                canManage={canManage}
                busy={(upload.isPending && upload.variables?.kind === kind) || (remove.isPending && remove.variables === kind)}
                onPick={(file) => upload.mutate({ kind, file })}
                onRemove={() => setRemoving(kind)}
                onZoom={setZoom}
              />
            ))}
          </div>
        )}
        {upload.error ? <ErrorLine>{errorMessage(upload.error)}</ErrorLine> : null}
        <Button tone="soft" onClick={onClose}>
          إغلاق
        </Button>
      </Dialog>

      {zoom ? (
        <Dialog title={DRIVER_DOCUMENT_LABELS[zoom.kind]} onClose={() => setZoom(null)} wide>
          {/* A signed private link: next/image would cache it past its expiry. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(zoom.url)} alt={DRIVER_DOCUMENT_LABELS[zoom.kind]} className="max-h-[70vh] w-full rounded-xl object-contain" />
          <a href={mediaUrl(zoom.url)} target="_blank" rel="noreferrer" className="text-center text-sm font-semibold text-tw underline">
            فتح في صفحة جديدة
          </a>
          <Button tone="soft" onClick={() => setZoom(null)}>
            إغلاق
          </Button>
        </Dialog>
      ) : null}

      {removing ? (
        <ConfirmDialog
          title={`حذف ${DRIVER_DOCUMENT_LABELS[removing]}؟`}
          message="الصورة هتتمسح نهائي."
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing)}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </>
  );
}

function Slot({
  kind,
  doc,
  canManage,
  busy,
  onPick,
  onRemove,
  onZoom,
}: {
  kind: DriverDocumentKind;
  doc: DriverDocument | undefined;
  canManage: boolean;
  busy: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
  onZoom: (doc: DriverDocument) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const label = DRIVER_DOCUMENT_LABELS[kind];
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-tw-line p-3">
      <span className="text-sm font-semibold">{label}</span>
      {doc ? (
        <button type="button" onClick={() => onZoom(doc)} aria-label={`تكبير ${label}`} className="overflow-hidden rounded-xl bg-tw-input">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl(doc.url)} alt={label} className="h-36 w-full object-cover" />
        </button>
      ) : (
        <div className="grid h-36 place-items-center rounded-xl bg-tw-input text-tw-ink-2">
          <span className="flex flex-col items-center gap-1 text-sm">
            <ImageOff className="size-6" aria-hidden />
            مش مرفوعة
          </span>
        </div>
      )}
      {doc ? <span className="text-xs text-tw-ink-2">رفعها {doc.uploadedBy || 'أدمن'} يوم {new Date(doc.uploadedAt).toLocaleDateString('ar-EG')}</span> : null}
      {canManage ? (
        <div className="flex gap-2">
          <Button tone="soft" className="h-9 flex-1 px-3" loading={busy} onClick={() => picker.current?.click()}>
            <Upload className="size-4" aria-hidden />
            {doc ? 'تغيير' : 'رفع'}
          </Button>
          {doc ? (
            <Button tone="danger" className="h-9 px-3" disabled={busy} onClick={onRemove} aria-label={`حذف ${label}`}>
              <Trash2 className="size-4" aria-hidden />
            </Button>
          ) : null}
          <input
            ref={picker}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            aria-label={`ملف ${label}`}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onPick(file);
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
