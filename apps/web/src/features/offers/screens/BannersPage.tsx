'use client';

import { type AdminBanner, type BannerOpens, type BannerPlace, RAIL } from '@tawsela/shared';
import { ArrowDown, ArrowUp, GalleryHorizontal, Pencil, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { ImageField, useUploading } from '@/components/ImageField';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, SelectField, Switch, TextField } from '@/components/ui';
import { useProducts, useStores } from '@/features/catalog/api/catalog';
import { useBanners, useDeleteBanner, useSaveBanner } from '../api/offers';

const OPENS_LABEL: Record<BannerOpens, string> = { store: 'صفحة المتجر', products: 'كل منتجات المتجر' };

const PAGE: Record<BannerPlace, { title: string; hint: string; opens: BannerOpens }> = {
  carousel: { title: 'البنرات المتحركة', hint: 'شرائح "العروض اللي تستاهل تجربها دلوقتي" في الشاشة الرئيسية، كل شريحة تفتح متجرها.', opens: 'store' },
  rail: { title: 'أشرطة المنتجات', hint: 'بنر فوق صف من منتجات المتجر في الشاشة الرئيسية (مثل بنر الماركت).', opens: 'products' },
};

/**
 * الشاشة الرئيسية › البنرات المتحركة and أشرطة المنتجات (contract §8.2, §11 A14, H1) [Client; layout ours]: one
 * page per place. The carousel's slides each open their store; a rail (the mart banner) sits over a row of
 * the store's products. Lower ترتيب comes first.
 */
export function BannersPage({ place }: { place: BannerPlace }) {
  const banners = useBanners();
  const save = useSaveBanner();
  const remove = useDeleteBanner();
  const [editing, setEditing] = useState<AdminBanner | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminBanner | null>(null);
  const page = PAGE[place];
  const mine = banners.data?.filter((b) => b.place === place) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{page.title}</h1>
          <p className="text-sm text-tw-ink-2">{page.hint}</p>
        </div>
        <Button onClick={() => setEditing('new')}>إضافة بنر</Button>
      </div>

      {banners.isPending || banners.isError ? (
        <LoadState error={banners.isError ? errorMessage(banners.error) : undefined} onRetry={() => void banners.refetch()} />
      ) : mine.length === 0 ? (
        <EmptyState icon={GalleryHorizontal} title="لا توجد بنرات بعد" />
      ) : (
        <DataTable
          label="البنرات"
          rows={mine}
          rowKey={(b) => b.id}
          columns={[
            {
              key: 'image',
              label: 'الصورة',
              // eslint-disable-next-line @next/next/no-img-element -- an uploaded image from the API
              render: (b) => <img src={mediaUrl(b.image) ?? ''} alt="" className="h-14 w-28 rounded-lg object-cover" />,
            },
            { key: 'store', label: 'المتجر', value: (b) => b.storeName, render: (b) => <span className="font-semibold">{b.storeName}</span> },
            ...(mine.some((b) => b.title) ? [{ key: 'title', label: 'العنوان', value: (b: AdminBanner) => b.title || null }] : []),
            ...(mine.some((b) => b.picks.length) ? [{ key: 'picks', label: 'منتجات مختارة', kind: 'number' as const, value: (b: AdminBanner) => b.picks.length || null }] : []),
            { key: 'opens', label: 'يفتح', value: (b) => OPENS_LABEL[b.opens] },
            { key: 'order', label: 'الترتيب', kind: 'number', value: (b) => b.sortOrder },
            {
              key: 'active',
              label: 'مفعّل',
              value: (b) => (b.active ? 1 : 0),
              render: (b) => <Switch label={`تفعيل بنر ${b.storeName}`} checked={b.active} disabled={save.isPending} onChange={(active) => save.mutate({ id: b.id, active })} />,
            },
            {
              key: 'actions',
              label: 'العمليات',
              render: (b) => (
                <div className="flex gap-1">
                  <IconButton label={`تعديل بنر ${b.storeName}`} onClick={() => setEditing(b)}>
                    <Pencil className="size-4" aria-hidden />
                  </IconButton>
                  <IconButton label={`حذف بنر ${b.storeName}`} onClick={() => setDeleting(b)}>
                    <Trash2 className="size-4" aria-hidden />
                  </IconButton>
                </div>
              ),
            },
          ]}
        />
      )}

      {editing ? <BannerDialog place={place} banner={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="حذف البنر"
          message={`سيختفي بنر ${deleting.storeName} من الرئيسية.`}
          busy={remove.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      ) : null}
    </div>
  );
}

/**
 * H4: a rail's products from any stores, in order, each with an optional sticker. Pick a store, then a
 * product to add it at the end. None keeps the banner's store's first products.
 */
function RailPicks({ picks, onChange }: { picks: AdminBanner['picks']; onChange: (next: AdminBanner['picks']) => void }) {
  const stores = useStores();
  const [from, setFrom] = useState('');
  const products = useProducts(from ? Number(from) : undefined);
  const storeName = stores.data?.find((s) => String(s.id) === from)?.name ?? '';
  const left = (products.data ?? []).filter((p) => !picks.some((x) => x.productId === p.id));
  const full = picks.length >= RAIL.maxPicks;
  const move = (i: number, by: -1 | 1) => {
    const next = [...picks];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-tw-line p-3">
      <p className="text-sm font-semibold">منتجات الشريط</p>
      <p className="text-xs text-tw-ink-2">من أي متجر. لو مفيش، الشريط بيعرض أول منتجات متجر البنر.</p>
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="متجر المنتج"
          value={from}
          options={[{ value: '', label: 'اختر متجراً' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
          onChange={setFrom}
        />
        <SelectField
          label="إضافة منتج"
          value=""
          options={[
            { value: '', label: full ? `الحد ${RAIL.maxPicks} منتج` : 'اختر منتجاً' },
            ...(full ? [] : left.map((p) => ({ value: String(p.id), label: p.name }))),
          ]}
          onChange={(v) => {
            const product = left.find((p) => String(p.id) === v);
            if (product) onChange([...picks, { productId: product.id, sticker: null, name: product.name, storeName }]);
          }}
        />
      </div>
      {picks.length ? (
        <ol aria-label="منتجات الشريط" className="flex flex-col divide-y divide-tw-line rounded-xl border border-tw-line">
          {picks.map((p, i) => (
            <li key={p.productId} aria-label={p.name} className="flex items-center gap-2 px-3 py-1.5">
              <span className="w-5 text-xs text-tw-ink-2">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="truncate text-xs text-tw-ink-2">{p.storeName}</p>
              </div>
              <input
                aria-label={`ملصق: ${p.name}`}
                value={p.sticker ?? ''}
                maxLength={RAIL.stickerMax}
                placeholder="ملصق (اختياري)"
                className="h-9 w-32 rounded-lg bg-tw-input px-2 text-xs outline-none placeholder:text-tw-ink-2"
                onChange={(e) => onChange(picks.map((x) => (x.productId === p.productId ? { ...x, sticker: e.target.value || null } : x)))}
              />
              <IconButton label={`لأعلى: ${p.name}`} disabled={i === 0} onClick={() => move(i, -1)}>
                <ArrowUp className="size-4" aria-hidden />
              </IconButton>
              <IconButton label={`لأسفل: ${p.name}`} disabled={i === picks.length - 1} onClick={() => move(i, 1)}>
                <ArrowDown className="size-4" aria-hidden />
              </IconButton>
              <IconButton label={`إزالة: ${p.name}`} onClick={() => onChange(picks.filter((x) => x.productId !== p.productId))}>
                <X className="size-4" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

function BannerDialog({ place, banner, onClose }: { place: BannerPlace; banner: AdminBanner | null; onClose: () => void }) {
  const stores = useStores();
  const save = useSaveBanner();
  const upload = useUploading();
  const [image, setImage] = useState<string | null>(banner?.image ?? null);
  const [storeId, setStoreId] = useState(banner ? String(banner.storeId) : '');
  // A rail opens the store's products as one grid, as Tawsilty's mart banner does.
  const [opens, setOpens] = useState<BannerOpens>(banner?.opens ?? PAGE[place].opens);
  const [sortOrder, setSortOrder] = useState(String(banner?.sortOrder ?? 0));
  // H4, rails: a heading, the line under it, and products picked from any stores.
  const [title, setTitle] = useState(banner?.title ?? '');
  const [subtitle, setSubtitle] = useState(banner?.subtitle ?? '');
  const [picks, setPicks] = useState<AdminBanner['picks']>(banner?.picks ?? []);
  const ready = !!image && storeId !== '' && Number.isInteger(Number(sortOrder)) && !upload.uploading;
  const rail = place === 'rail';
  const railFields = rail ? { title: title.trim() || null, subtitle: subtitle.trim() || null, picks: picks.map(({ productId, sticker }) => ({ productId, sticker })) } : {};

  return (
    <Dialog title={banner ? `تعديل بنر ${banner.storeName}` : 'إضافة بنر'} onClose={onClose}>
      {/* Locked while saving, so what is sent is what the admin sees; a failed save unlocks it again. */}
      <fieldset disabled={save.isPending} className="contents">
        <ImageField label="صورة البنر" value={image} onChange={setImage} onBusyChange={upload.onBusyChange} />
        <SelectField
          label="المتجر"
          value={storeId}
          options={[{ value: '', label: 'اختر متجراً' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
          onChange={setStoreId}
        />
        <SelectField label="يفتح" value={opens} options={(['store', 'products'] as const).map((o) => ({ value: o, label: OPENS_LABEL[o] }))} onChange={setOpens} />
        <TextField label="الترتيب" inputMode="numeric" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
        {rail ? (
          <>
            <TextField label="العنوان" value={title} maxLength={RAIL.titleMax} placeholder="فطارك جاهز علي ذوقك ❤️ (اختياري)" onChange={(e) => setTitle(e.target.value)} />
            <TextField label="السطر تحت العنوان" value={subtitle} maxLength={RAIL.subtitleMax} placeholder="اختيارك بقي اسهل (اختياري)" onChange={(e) => setSubtitle(e.target.value)} />
            <RailPicks picks={picks} onChange={setPicks} />
          </>
        ) : null}
      </fieldset>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions
        ready={ready}
        busy={save.isPending}
        onSave={() =>
          save.mutate(
            { id: banner?.id, image: image!, storeId: Number(storeId), place, opens, sortOrder: Number(sortOrder), active: banner?.active ?? true, ...railFields },
            { onSuccess: onClose },
          )
        }
        onClose={onClose}
      />
    </Dialog>
  );
}
