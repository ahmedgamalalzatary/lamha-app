'use client';

import { HOME_TEXT_MAX, type HomeTexts, OFFER_KINDS, type OfferKind } from '@tawsela/shared';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { ImageField, useUploading } from '@/components/ImageField';
import { Button, ErrorLine, LoadState, TextField } from '@/components/ui';
import { useHomeTexts, useSaveHomeTexts } from '../api/catalog';

/** The app's own words for each tile (shown as the field's hint). */
const TILE_NAME: Record<OfferKind, string> = { discounts: 'عروض حصرية لك', coupons: 'استخدم كوبون', delivery: 'عروض التوصيل' };

/**
 * الشاشة الرئيسية › نصوص وصور الرئيسية (H3) [Owner, 2026-11-29; layout ours]: the headings over the carousel,
 * نقاطي والمحفظة and العروض والكوبونات, and each offer tile's title and picture. An empty field keeps the app's own
 * words (shown as its hint, and translated in English); a tile without a picture keeps its colour and icon.
 */
export function HomeTextsPage() {
  const texts = useHomeTexts();
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">نصوص وصور الرئيسية</h1>
        <p className="text-sm text-tw-ink-2">العناوين وصور مربعات العروض في الشاشة الرئيسية. الخانة الفاضية بتفضل بكلام التطبيق الأصلي (المكتوب باهت جواها).</p>
      </div>
      {texts.isPending || texts.isError ? (
        <LoadState error={texts.isError ? errorMessage(texts.error) : undefined} onRetry={() => void texts.refetch()} />
      ) : (
        <TextsForm initial={texts.data} />
      )}
    </div>
  );
}

function TextsForm({ initial }: { initial: HomeTexts }) {
  const save = useSaveHomeTexts();
  const upload = useUploading();
  const [draft, setDraft] = useState<HomeTexts>(initial);
  const [saved, setSaved] = useState(false);
  const edit = (change: Partial<HomeTexts>) => {
    setSaved(false);
    setDraft((d) => ({ ...d, ...change }));
  };
  const editTile = (kind: OfferKind, change: Partial<HomeTexts['offerTiles'][OfferKind]>) =>
    edit({ offerTiles: { ...draft.offerTiles, [kind]: { ...draft.offerTiles[kind], ...change } } });
  const text = (value: string) => (value.trim() === '' ? null : value);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate(draft, { onSuccess: (next) => (setDraft(next), setSaved(true)) });
      }}
    >
      {/* Locked while saving, so the saved answer never overwrites something typed meanwhile. */}
      <fieldset disabled={save.isPending} className="flex flex-col gap-5">
        <TextField
          label="عنوان البنرات المتحركة"
          value={draft.carouselTitle ?? ''}
          placeholder="العروض اللي تستاهل تجربها دلوقتي…"
          maxLength={HOME_TEXT_MAX}
          onChange={(e) => edit({ carouselTitle: text(e.target.value) })}
        />
        <TextField
          label="عنوان نقاطي والمحفظة"
          value={draft.pointsTitle ?? ''}
          placeholder="بدون عنوان"
          maxLength={HOME_TEXT_MAX}
          onChange={(e) => edit({ pointsTitle: text(e.target.value) })}
        />
        <TextField
          label="عنوان العروض والكوبونات"
          value={draft.offersTitle ?? ''}
          placeholder="العروض والكوبونات"
          maxLength={HOME_TEXT_MAX}
          onChange={(e) => edit({ offersTitle: text(e.target.value) })}
        />
        <div className="grid gap-4 sm:grid-cols-3">
          {OFFER_KINDS.map((kind) => (
            <fieldset key={kind} className="flex flex-col gap-3 rounded-2xl border border-tw-line p-4">
              <legend className="px-1 text-sm font-semibold">{TILE_NAME[kind]}</legend>
              <TextField
                label="العنوان"
                value={draft.offerTiles[kind].title ?? ''}
                placeholder={TILE_NAME[kind]}
                maxLength={HOME_TEXT_MAX}
                onChange={(e) => editTile(kind, { title: text(e.target.value) })}
              />
              <ImageField label="الصورة" value={draft.offerTiles[kind].image} onChange={(image) => editTile(kind, { image })} onBusyChange={upload.onBusyChange} />
            </fieldset>
          ))}
        </div>
      </fieldset>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-3">
        <Button type="submit" loading={save.isPending} disabled={upload.uploading}>
          حفظ
        </Button>
        {saved ? (
          <span role="status" className="text-sm font-semibold text-tw-ok">
            تم الحفظ
          </span>
        ) : null}
      </div>
    </form>
  );
}
