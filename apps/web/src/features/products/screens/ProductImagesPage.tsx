'use client';

import { PRODUCT_IMAGES_MAX, type ProductImagesRow } from '@tawsela/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImageOff, ImagePlus, RefreshCw } from 'lucide-react';
import { useId, useState } from 'react';
import { photoName } from '@/components/PhotosField';
import { EmptyState, ErrorLine, LoadState, SelectField } from '@/components/ui';
import { api, mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { uploadImage } from '@/core/api/uploads';
import { useStores } from '@/features/catalog/api/catalog';

const KEY = ['admin', 'product-images'] as const;

const useProductImages = (storeId: string, missing: boolean) =>
  useQuery({
    queryKey: [...KEY, storeId, missing],
    queryFn: () => {
      const q = new URLSearchParams();
      if (storeId) q.set('storeId', storeId);
      if (missing) q.set('missing', 'true');
      return api.request<ProductImagesRow[]>(`/admin/product-images${q.size ? `?${q}` : ''}`);
    },
  });

/** Uploads the photo, then saves the product's list with it in `slot` (one past the end adds it). */
function useReplacePhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ row, slot, file }: { row: ProductImagesRow; slot: number; file: File }) => {
      const { url } = await uploadImage(file);
      const images = [...row.images];
      images[slot] = url;
      return api.request(`/admin/products/${row.id}`, { method: 'PATCH', body: { images } });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}

/** A hidden file input behind a small round button. */
function PickPhoto({ label, icon, disabled, onPick }: { label: string; icon: 'replace' | 'add'; disabled: boolean; onPick: (f: File) => void }) {
  const id = useId();
  const Icon = icon === 'add' ? ImagePlus : RefreshCw;
  return (
    <>
      <label htmlFor={id} title={label} className={`grid size-7 cursor-pointer place-items-center rounded-full bg-white/90 text-tw-700 shadow ${disabled ? 'pointer-events-none opacity-50' : ''}`}>
        <Icon className="size-3.5" aria-hidden />
      </label>
      <input
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        aria-label={label}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onPick(file);
          e.target.value = '';
        }}
      />
    </>
  );
}

function ProductCard({ row }: { row: ProductImagesRow }) {
  const replace = useReplacePhoto();
  const pick = (slot: number) => (file: File) => replace.mutate({ row, slot, file });
  return (
    <li className="flex flex-col gap-2 rounded-2xl border border-tw-line bg-white p-3">
      <div>
        <p className="font-semibold">{row.name}</p>
        <p className="text-xs text-tw-ink-2">
          {row.storeName} · {row.categoryName}
          {row.active ? '' : ' · غير متاح'}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {row.images.map((p, i) => (
          <div key={p} className="relative size-20 overflow-hidden rounded-xl bg-tw-input">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(p)} alt={`${photoName(i)}: ${row.name}`} className="size-full object-cover" />
            <div className="absolute bottom-1 start-1">
              <PickPhoto label={`استبدال ${photoName(i)}: ${row.name}`} icon="replace" disabled={replace.isPending} onPick={pick(i)} />
            </div>
          </div>
        ))}
        {row.images.length === 0 ? (
          <div className="grid size-20 place-items-center rounded-xl bg-tw-input text-center text-xs text-tw-ink-2">
            <ImageOff className="size-5" aria-hidden />
            بدون صورة
          </div>
        ) : null}
        {row.images.length < PRODUCT_IMAGES_MAX ? (
          <div className="grid size-20 place-items-center rounded-xl border border-dashed border-tw-line">
            <PickPhoto label={`إضافة صورة: ${row.name}`} icon="add" disabled={replace.isPending} onPick={pick(row.images.length)} />
          </div>
        ) : null}
      </div>
      {replace.isPending ? <p className="text-xs text-tw-ink-2">جارٍ الرفع…</p> : null}
      {replace.isError ? <ErrorLine>{errorMessage(replace.error)}</ErrorLine> : null}
    </li>
  );
}

/**
 * المنتجات والكتالوج › صور المنتجات (D18): a grid of every product's photos, filtered by store and
 * "بدون صورة بس", where each photo can be replaced and one added up to the six.
 */
export function ProductImagesPage() {
  const stores = useStores();
  const [storeId, setStoreId] = useState('');
  const [missing, setMissing] = useState(false);
  const rows = useProductImages(storeId, missing);
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">صور المنتجات</h1>
      <div className="flex flex-wrap items-end gap-4">
        <SelectField label="المورد" value={storeId} options={[{ value: '', label: 'كل الموردين' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]} onChange={setStoreId} />
        <label className="flex h-12 items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={missing} onChange={(e) => setMissing(e.target.checked)} className="size-4 accent-tw" />
          بدون صورة بس
        </label>
        {rows.data ? <span className="pb-3 text-sm text-tw-ink-2">{rows.data.length} منتج</span> : null}
      </div>
      {rows.isPending || rows.isError ? (
        <LoadState error={rows.isError ? errorMessage(rows.error) : undefined} onRetry={() => void rows.refetch()} />
      ) : rows.data.length === 0 ? (
        <EmptyState icon={ImageOff} title={missing ? 'كل المنتجات ليها صور' : 'لا توجد منتجات'} />
      ) : (
        <ul aria-label="المنتجات" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.data.map((r) => (
            <ProductCard key={r.id} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
}
