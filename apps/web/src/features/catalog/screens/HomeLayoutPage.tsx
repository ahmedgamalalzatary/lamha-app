'use client';

import type { AdminHomeBlock, HomeBlockKind } from '@tawsela/shared';
import { ArrowDown, ArrowUp, LayoutTemplate } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, Switch } from '@/components/ui';
import { useZones } from '@/features/zones/api/zones';
import { useHomeLayout, useSaveHomeLayout } from '../api/catalog';

const FIXED_NAME: Record<Exclude<HomeBlockKind, 'section' | 'rail'>, string> = {
  points: 'نقاطي والمحفظة',
  tiles: 'مربعات الرئيسية',
  carousel: 'البنرات المتحركة',
  invite: 'كارت دعوة الأصدقاء',
  offers: 'العروض والكوبونات',
  stores: 'كل المطاعم',
  cartbar: 'شريط الفاتورة العائم',
};

const nameOf = (b: AdminHomeBlock): string =>
  b.kind === 'section' ? `قسم ملون: ${b.title}` : b.kind === 'rail' ? `شريط منتجات: ${b.title}` : FIXED_NAME[b.kind];

/**
 * الشاشة الرئيسية › ترتيب الشاشة الرئيسية (H2) [Owner, 2026-11-29; layout ours]: every block of the app's home in
 * the order the customer sees it, each with move up and down and a "ظاهر" switch. Each change saves at once.
 * The header and the order-in-progress strip are always on top and are not listed.
 */
export function HomeLayoutPage() {
  const layout = useHomeLayout();
  const save = useSaveHomeLayout();
  const zones = useZones();
  const [error, setError] = useState<string>();
  const [zonesOf, setZonesOf] = useState<AdminHomeBlock | null>(null);
  // H6: "كل المناطق", or the chosen zones' names.
  const zonesText = (ids: number[]) => (ids.length ? ids.map((id) => zones.data?.find((z) => z.id === id)?.name ?? `#${id}`).join('، ') : 'كل المناطق');

  const commit = (blocks: AdminHomeBlock[], onDone?: () => void) => {
    setError(undefined);
    save.mutate(
      blocks.map(({ key, visible, zoneIds }) => ({ key, visible, zoneIds })),
      { onError: (e) => setError(errorMessage(e)), onSuccess: onDone },
    );
  };

  const move = (blocks: AdminHomeBlock[], index: number, by: -1 | 1) => {
    const next = [...blocks];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    commit(next);
  };

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">ترتيب الشاشة الرئيسية</h1>
        <p className="text-sm text-tw-ink-2">
          ترتيب أقسام الشاشة الرئيسية في التطبيق من فوق لتحت، وإظهار أو إخفاء أي قسم. العنوان وشريط الطلب الجاري ثابتين فوق دايماً. القسم الملون أو الشريط الجديد يظهر في
          آخر القائمة.
        </p>
        <p className="mt-2 flex gap-4 text-sm font-semibold text-tw">
          <Link href="/home-screen/sections" className="underline">
            إضافة قسم ملون
          </Link>
          <Link href="/home-screen/rails" className="underline">
            إضافة شريط منتجات
          </Link>
        </p>
      </div>
      {error ? <ErrorLine>{error}</ErrorLine> : null}
      {layout.isPending || layout.isError ? (
        <LoadState error={layout.isError ? errorMessage(layout.error) : undefined} onRetry={() => void layout.refetch()} />
      ) : layout.data.length === 0 ? (
        <EmptyState icon={LayoutTemplate} title="لا توجد أقسام" />
      ) : (
        <ol aria-label="أقسام الشاشة الرئيسية" className="flex flex-col rounded-2xl border border-tw-line">
          {layout.data.map((b, i, all) => (
            <li key={b.key} aria-label={nameOf(b)} className="flex items-center gap-3 border-t border-tw-line px-4 py-2 first:border-t-0">
              <span className="w-5 text-xs text-tw-ink-2">{i + 1}</span>
              <div className="size-10 shrink-0 overflow-hidden rounded-lg bg-tw-input">
                {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded image from the API */}
                {b.image ? <img src={mediaUrl(b.image)} alt="" className="size-full object-cover" /> : null}
              </div>
              <div className={`min-w-0 flex-1 ${b.visible ? '' : 'opacity-50'}`}>
                <p className="truncate font-semibold">{nameOf(b)}</p>
                {b.active ? null : <p className="text-xs text-tw-ink-2">البنر موقوف من صفحة أشرطة المنتجات</p>}
                {b.kind === 'cartbar' ? <p className="text-xs text-tw-ink-2">يظهر عائم تحت الشاشة لما العميل يكون عنده سلة، مكانه في الترتيب مش مهم</p> : null}
                {b.kind === 'stores' ? <p className="text-xs text-tw-ink-2">قائمة كل المطاعم بالترتيب والفلاتر</p> : null}
              </div>
              {b.kind === 'cartbar' ? null : (
                <button
                  type="button"
                  aria-label={`المناطق: ${zonesText(b.zoneIds)}`}
                  onClick={() => setZonesOf(b)}
                  className="max-w-28 truncate rounded-full bg-tw-input px-3 py-1 text-xs font-semibold text-tw-ink-2"
                >
                  {zonesText(b.zoneIds)}
                </button>
              )}
              <Switch label="ظاهر" checked={b.visible} disabled={save.isPending} onChange={(visible) => commit(all.map((x) => (x.key === b.key ? { ...x, visible } : x)))} />
              <IconButton label="تحريك لأعلى" disabled={i === 0 || save.isPending} onClick={() => move(all, i, -1)}>
                <ArrowUp className="size-4" aria-hidden />
              </IconButton>
              <IconButton label="تحريك لأسفل" disabled={i === all.length - 1 || save.isPending} onClick={() => move(all, i, 1)}>
                <ArrowDown className="size-4" aria-hidden />
              </IconButton>
            </li>
          ))}
        </ol>
      )}
      {zonesOf && layout.data ? (
        <ZonesDialog
          block={zonesOf}
          name={nameOf(zonesOf)}
          zones={zones.data ?? []}
          busy={save.isPending}
          onSave={(zoneIds) => commit(layout.data.map((x) => (x.key === zonesOf.key ? { ...x, zoneIds } : x)), () => setZonesOf(null))}
          onClose={() => setZonesOf(null)}
        />
      ) : null}
    </div>
  );
}

/** H6: the zones a block shows in; none ticked: every zone. */
function ZonesDialog({
  block,
  name,
  zones,
  busy,
  onSave,
  onClose,
}: {
  block: AdminHomeBlock;
  name: string;
  zones: { id: number; name: string }[];
  busy: boolean;
  onSave: (zoneIds: number[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<number[]>(block.zoneIds);
  return (
    <Dialog title={`مناطق ${name}`} onClose={onClose}>
      <p className="text-sm text-tw-ink-2">يظهر بس للعملاء في المناطق دي. من غير اختيار: يظهر في كل المناطق.</p>
      <div className="flex flex-col gap-2">
        {zones.map((z) => (
          <label key={z.id} className="flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={picked.includes(z.id)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, z.id] : p.filter((id) => id !== z.id)))}
              className="size-4 accent-tw"
            />
            {z.name}
          </label>
        ))}
      </div>
      <DialogActions ready busy={busy} onSave={() => onSave(picked)} onClose={onClose} />
    </Dialog>
  );
}
