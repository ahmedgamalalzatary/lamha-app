'use client';

import {
  type AdminPopup,
  POPUP_FREQUENCIES,
  POPUP_FREQUENCY_LABELS,
  POPUP_PROBLEM_TEXT,
  POPUP_TARGET_LABELS,
  POPUP_TARGETS,
  POPUP_TITLE_MAX,
  POPUP_URL_MAX,
  type PopupFrequency,
  type PopupInput,
  type PopupTarget,
  popupProblem,
} from '@tawsela/shared';
import { Megaphone, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { DataTable } from '@/components/DataTable';
import { ImageField, useUploading } from '@/components/ImageField';
import { Button, ConfirmDialog, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, SelectField, Switch, TextField } from '@/components/ui';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useProducts, useStores } from '@/features/catalog/api/catalog';
import { useZones } from '@/features/zones/api/zones';
import { useDeletePopup, usePopups, useSavePopup } from '../api/popups';

/** "20/12 → 22/12", or "دايماً". */
function daysText(p: AdminPopup): string {
  const d = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
  if (!p.startsOn && !p.endsOn) return 'دايماً';
  if (p.startsOn && p.endsOn) return `${d(p.startsOn)} ← ${d(p.endsOn)}`;
  return p.startsOn ? `من ${d(p.startsOn)}` : `لحد ${d(p.endsOn!)}`;
}

const hoursText = (p: AdminPopup) => (p.dailyFrom && p.dailyTo ? `${p.dailyFrom} لـ ${p.dailyTo}` : 'طول اليوم');

function opensText(p: AdminPopup): string {
  if (p.target === 'store') return `${POPUP_TARGET_LABELS.store}: ${p.storeName ?? ''}`;
  if (p.target === 'product') return `${POPUP_TARGET_LABELS.product}: ${p.productName ?? ''}`;
  if (p.target === 'link') return p.url ?? '';
  return POPUP_TARGET_LABELS.none;
}

/**
 * الشاشة الرئيسية › الإعلانات المنبثقة [Owner, 2026-12-20, after Rabbito's]: an image over the app's home
 * when it opens, with an X. Per pop-up: what a tap opens, how often one customer sees it, its days, its
 * daily hours (past midnight is fine: 17:00 to 03:00), its zones, and on/off. When several run at once, the
 * newest one the customer is due goes first; one per app launch.
 */
export function PopupsPage() {
  const popups = usePopups();
  const zones = useZones();
  const save = useSavePopup();
  const remove = useDeletePopup();
  const [editing, setEditing] = useState<AdminPopup | 'new' | null>(null);
  const [deleting, setDeleting] = useState<AdminPopup | null>(null);
  const zoneName = (id: number) => zones.data?.find((z) => z.id === id)?.name ?? `#${id}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">الإعلانات المنبثقة</h1>
          <p className="text-sm text-tw-ink-2">صورة بتظهر فوق الشاشة الرئيسية لما العميل يفتح التطبيق، وفيها زرار X يقفلها. لو أكتر من إعلان شغالين، الأحدث بيظهر الأول، وإعلان واحد بس في كل فتحة.</p>
        </div>
        <Button onClick={() => setEditing('new')}>إضافة إعلان</Button>
      </div>

      {popups.isPending || popups.isError ? (
        <LoadState error={popups.isError ? errorMessage(popups.error) : undefined} onRetry={() => void popups.refetch()} />
      ) : popups.data.length === 0 ? (
        <EmptyState icon={Megaphone} title="مفيش إعلانات منبثقة لسه" />
      ) : (
        <DataTable
          label="الإعلانات المنبثقة"
          rows={popups.data}
          rowKey={(p) => p.id}
          columns={[
            {
              key: 'image',
              label: 'الصورة',
              // eslint-disable-next-line @next/next/no-img-element -- an uploaded image from the API
              render: (p) => <img src={mediaUrl(p.image) ?? ''} alt="" className="h-20 w-16 rounded-lg object-cover" />,
            },
            { key: 'title', label: 'الاسم', value: (p) => p.title, render: (p) => <span className="font-semibold">{p.title}</span> },
            { key: 'opens', label: 'لما يدوس عليه', value: opensText },
            { key: 'frequency', label: 'بيظهر', value: (p) => POPUP_FREQUENCY_LABELS[p.frequency] },
            { key: 'days', label: 'الأيام', value: daysText },
            { key: 'hours', label: 'الساعات', value: hoursText },
            { key: 'zones', label: 'المناطق', value: (p) => (p.zoneIds.length ? p.zoneIds.map(zoneName).join('، ') : 'كل المناطق') },
            {
              key: 'active',
              label: 'مفعّل',
              value: (p) => (p.active ? 1 : 0),
              render: (p) => <Switch label={`تفعيل ${p.title}`} checked={p.active} disabled={save.isPending} onChange={(active) => save.mutate({ id: p.id, active })} />,
            },
            {
              key: 'actions',
              label: 'العمليات',
              render: (p) => (
                <div className="flex gap-1">
                  <IconButton label={`تعديل ${p.title}`} onClick={() => setEditing(p)}>
                    <Pencil className="size-4" aria-hidden />
                  </IconButton>
                  <IconButton label={`حذف ${p.title}`} onClick={() => setDeleting(p)}>
                    <Trash2 className="size-4" aria-hidden />
                  </IconButton>
                </div>
              ),
            },
          ]}
        />
      )}

      {editing ? <PopupDialog popup={editing === 'new' ? null : editing} zones={zones.data ?? []} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="حذف الإعلان"
          message={`"${deleting.title}" هيتمسح ومش هيظهر للعملاء تاني.`}
          busy={remove.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      ) : null}
    </div>
  );
}

function PopupDialog({ popup, zones, onClose }: { popup: AdminPopup | null; zones: { id: number; name: string }[]; onClose: () => void }) {
  const stores = useStores();
  const save = useSavePopup();
  const upload = useUploading();
  const [title, setTitle] = useState(popup?.title ?? '');
  const [image, setImage] = useState<string | null>(popup?.image ?? null);
  const [target, setTarget] = useState<PopupTarget>(popup?.target ?? 'none');
  const [storeId, setStoreId] = useState(popup?.storeId ? String(popup.storeId) : '');
  // A product is picked from its store's list.
  const [productStore, setProductStore] = useState('');
  const products = useProducts(productStore ? Number(productStore) : undefined);
  const [productId, setProductId] = useState(popup?.productId ? String(popup.productId) : '');
  const [url, setUrl] = useState(popup?.url ?? '');
  const [frequency, setFrequency] = useState<PopupFrequency>(popup?.frequency ?? 'daily');
  const [startsOn, setStartsOn] = useState(popup?.startsOn ?? '');
  const [endsOn, setEndsOn] = useState(popup?.endsOn ?? '');
  const [dailyFrom, setDailyFrom] = useState(popup?.dailyFrom ?? '');
  const [dailyTo, setDailyTo] = useState(popup?.dailyTo ?? '');
  const [zoneIds, setZoneIds] = useState<number[]>(popup?.zoneIds ?? []);

  const input: PopupInput = {
    title: title.trim(),
    image: image ?? '',
    target,
    storeId: storeId ? Number(storeId) : null,
    productId: productId ? Number(productId) : null,
    url: url.trim() || null,
    frequency,
    active: popup?.active ?? true,
    startsOn: startsOn || null,
    endsOn: endsOn || null,
    dailyFrom: dailyFrom || null,
    dailyTo: dailyTo || null,
    zoneIds,
  };
  const problem = popupProblem(input);
  const ready = !!input.title && !!image && !problem && !upload.uploading;

  return (
    <Dialog title={popup ? `تعديل ${popup.title}` : 'إضافة إعلان منبثق'} onClose={onClose}>
      <fieldset disabled={save.isPending} className="contents">
        <TextField label="اسم الإعلان (ليك إنت بس، العميل مش بيشوفه)" value={title} maxLength={POPUP_TITLE_MAX} onChange={(e) => setTitle(e.target.value)} />
        <ImageField label="الصورة (اللي العميل بيشوفها، الأفضل طولية)" value={image} onChange={setImage} onBusyChange={upload.onBusyChange} />

        <SelectField label="لما العميل يدوس على الصورة" value={target} options={POPUP_TARGETS.map((t) => ({ value: t, label: POPUP_TARGET_LABELS[t] }))} onChange={setTarget} />
        {target === 'store' ? (
          <SelectField
            label="المتجر"
            value={storeId}
            options={[{ value: '', label: 'اختر متجراً' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
            onChange={setStoreId}
          />
        ) : null}
        {target === 'product' ? (
          <div className="grid grid-cols-2 gap-3">
            <SelectField
              label="متجر المنتج"
              value={productStore}
              options={[{ value: '', label: 'اختر متجراً' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
              onChange={(v) => {
                setProductStore(v);
                setProductId('');
              }}
            />
            <SelectField
              label={popup?.productName && productId === String(popup.productId) && !productStore ? `المنتج: ${popup.productName}` : 'المنتج'}
              value={productStore ? productId : ''}
              options={[{ value: '', label: productStore ? 'اختر منتجاً' : 'اختر المتجر الأول' }, ...(products.data ?? []).map((p) => ({ value: String(p.id), label: p.name }))]}
              onChange={setProductId}
            />
          </div>
        ) : null}
        {target === 'link' ? <TextField label="الرابط" dir="ltr" placeholder="https://" value={url} maxLength={POPUP_URL_MAX} onChange={(e) => setUrl(e.target.value)} /> : null}

        <SelectField label="بيظهر لنفس العميل" value={frequency} options={POPUP_FREQUENCIES.map((f) => ({ value: f, label: POPUP_FREQUENCY_LABELS[f] }))} onChange={setFrequency} />

        <div className="grid grid-cols-2 gap-3">
          <TextField label="من يوم (اختياري)" type="date" dir="ltr" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          <TextField label="ليوم (اختياري)" type="date" dir="ltr" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          <TextField label="كل يوم من الساعة (اختياري)" type="time" dir="ltr" value={dailyFrom} onChange={(e) => setDailyFrom(e.target.value)} />
          <TextField label="لحد الساعة" type="time" dir="ltr" value={dailyTo} onChange={(e) => setDailyTo(e.target.value)} />
        </div>
        <p className="text-xs text-tw-ink-2">بتوقيت القاهرة. ينفع يعدّي نص الليل، زي من 17:00 لـ 03:00: الساعات بعد نص الليل بتتحسب على اليوم اللي قبله.</p>

        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold">المناطق</p>
          <p className="text-xs text-tw-ink-2">من غير اختيار: بيظهر في كل المناطق.</p>
          <div className="grid grid-cols-2 gap-2">
            {zones.map((z) => (
              <label key={z.id} className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={zoneIds.includes(z.id)}
                  onChange={(e) => setZoneIds((p) => (e.target.checked ? [...p, z.id] : p.filter((id) => id !== z.id)))}
                  className="size-4 accent-tw"
                />
                {z.name}
              </label>
            ))}
          </div>
        </div>
      </fieldset>
      {problem && (title || image) ? <ErrorLine>{POPUP_PROBLEM_TEXT[problem]}</ErrorLine> : null}
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onSave={() => save.mutate({ id: popup?.id, ...input }, { onSuccess: onClose })} onClose={onClose} />
    </Dialog>
  );
}
