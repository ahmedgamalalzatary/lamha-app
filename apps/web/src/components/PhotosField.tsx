'use client';

import { ArrowLeft, ArrowRight, ImagePlus, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { uploadImage, useUploadPath } from '@/core/api/uploads';
import { ErrorLine } from './ui';

/** "الصورة الرئيسية" for the first, "الصورة 2" and on for the rest. */
export const photoName = (i: number) => (i === 0 ? 'الصورة الرئيسية' : `الصورة ${i + 1}`);

const move = (list: string[], from: number, to: number) => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
};

/**
 * D18: a product's photos, up to `max`, the first the main one: each with قدّم / أخّر and delete, and
 * "إضافة صورة" (uploaded at once, to the admin's or the partner's route). The form keeps the paths.
 */
export function PhotosField({
  label,
  value,
  max,
  onChange,
  onBusyChange,
}: {
  label: string;
  value: string[];
  max: number;
  onChange: (paths: string[]) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const path = useUploadPath();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  // The latest list, so an upload that ends after another change adds to it, not to the old one.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const add = async (file: File) => {
    setBusy(true);
    onBusyChange?.(true);
    setError(undefined);
    try {
      const { url } = await uploadImage(file, path);
      onChange([...latest.current, url].slice(0, max));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      if (input.current) input.current.value = '';
    }
  };

  const button = 'grid size-7 place-items-center rounded-full bg-white/90 text-tw-ink shadow disabled:opacity-40';
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium text-tw-ink">
        {label} <span className="text-xs font-normal text-tw-ink-2">(حتى {max}، الأولى هي الرئيسية)</span>
      </span>
      <ul aria-label={label} className="flex flex-wrap gap-2">
        {value.map((p, i) => (
          <li key={p} className="relative size-24 overflow-hidden rounded-xl bg-tw-input">
            {/* Uploaded images are already resized by the API; a plain <img> is enough here. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(p)} alt={photoName(i)} className="size-full object-cover" />
            {i === 0 ? <span className="absolute inset-x-0 top-0 bg-tw/85 py-0.5 text-center text-[10px] font-semibold text-white">الرئيسية</span> : null}
            <div className="absolute inset-x-1 bottom-1 flex justify-between">
              {/* RTL: earlier is to the right. */}
              <button type="button" aria-label={`قدّم ${photoName(i)}`} disabled={i === 0 || busy} onClick={() => onChange(move(value, i, i - 1))} className={button}>
                <ArrowRight className="size-3.5" aria-hidden />
              </button>
              <button type="button" aria-label={`حذف ${photoName(i)}`} disabled={busy} onClick={() => onChange(value.filter((_, j) => j !== i))} className={`${button} text-tw-danger`}>
                <Trash2 className="size-3.5" aria-hidden />
              </button>
              <button type="button" aria-label={`أخّر ${photoName(i)}`} disabled={i === value.length - 1 || busy} onClick={() => onChange(move(value, i, i + 1))} className={button}>
                <ArrowLeft className="size-3.5" aria-hidden />
              </button>
            </div>
          </li>
        ))}
      </ul>
      {value.length < max ? (
        <div>
          <label
            htmlFor={inputId}
            className={`inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-tw-50 px-4 text-sm font-semibold text-tw-700 hover:bg-tw-100 ${busy ? 'pointer-events-none opacity-50' : ''}`}
          >
            <ImagePlus className="size-4" aria-hidden />
            {busy ? 'جارٍ الرفع…' : 'إضافة صورة'}
          </label>
          <input
            ref={input}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={`إضافة صورة: ${label}`}
            disabled={busy}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void add(file);
            }}
          />
        </div>
      ) : null}
      {error ? <ErrorLine>{error}</ErrorLine> : null}
    </div>
  );
}
