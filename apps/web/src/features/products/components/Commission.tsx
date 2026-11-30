'use client';

import { commissionHint, isAppPercent, resolvePercent, type StoreCommissions } from '@tawsela/shared';
import { Percent } from 'lucide-react';
import { useState } from 'react';
import { Dialog, DialogActions, ErrorLine, IconButton, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useSetAppPercent } from '../../catalog/api/catalog';

/** A product's own percent and what it would follow without it (D3). */
export function productCommission(c: StoreCommissions, productId: number) {
  const p = c.products.find((x) => x.id === productId);
  const cat = c.categories.find((x) => x.id === p?.categoryId);
  const main = c.categories.find((x) => x.id === cat?.parentId);
  const above = resolvePercent({ product: null, category: cat?.appPercent ?? null, mainCategory: main?.appPercent ?? null, store: c.store, global: c.global });
  return { own: p?.appPercent ?? null, follows: commissionHint(above) };
}

/** A category's own percent and what it would follow without it. */
export function categoryCommission(c: StoreCommissions, categoryId: number) {
  const cat = c.categories.find((x) => x.id === categoryId);
  const main = c.categories.find((x) => x.id === cat?.parentId);
  const above = resolvePercent({ product: null, category: null, mainCategory: main?.appPercent ?? null, store: c.store, global: c.global });
  return { own: cat?.appPercent ?? null, follows: commissionHint(above) };
}

/** "٪20", or "يتبع القسم ٪15" when the field is empty. */
export const commissionText = (v: { own: number | null; follows: string }) => (v.own === null ? v.follows : `٪${v.own}`);

const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;

/** The button and its dialog: a percent, or empty to follow the level above. */
export function CommissionButton({ kind, id, name, label, value }: { kind: 'product' | 'category'; id: number; name: string; label: string; value: { own: number | null; follows: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton label={label} onClick={() => setOpen(true)}>
        <Percent className="size-4" aria-hidden />
      </IconButton>
      {open ? <CommissionDialog kind={kind} id={id} name={name} value={value} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function CommissionDialog({ kind, id, name, value, onClose }: { kind: 'product' | 'category'; id: number; name: string; value: { own: number | null; follows: string }; onClose: () => void }) {
  const save = useSetAppPercent();
  const [text, setText] = useState(value.own === null ? '' : String(value.own));
  const trimmed = text.trim();
  const percent = trimmed === '' ? null : PERCENT.test(trimmed) ? Number(trimmed) : Number.NaN;
  const ready = isAppPercent(percent) && percent !== value.own;
  return (
    <Dialog title={`حق التطبيق: ${name}`} onClose={onClose}>
      <TextField label="حق التطبيق (%)" inputMode="decimal" value={text} placeholder={value.follows} onChange={(e) => setText(e.target.value)} />
      <p className="text-sm text-tw-ink-2">سيبه فاضي يتبع اللي فوقه. الطلبات اللي اتعملت قبل كده بتفضل بنسبتها.</p>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => isAppPercent(percent) && save.mutate({ kind, id, appPercent: percent }, { onSuccess: onClose })} />
    </Dialog>
  );
}
