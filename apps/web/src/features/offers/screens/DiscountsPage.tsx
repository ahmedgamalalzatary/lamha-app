'use client';

import { formatMoney, type PaidBy, type Product } from '@tawsela/shared';
import { Tag } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, Dialog, DialogActions, EmptyState, ErrorLine, LoadState, SelectField, TextField } from '@/components/ui';
import { useStores } from '@/features/catalog/api/catalog';
import { useSetDiscount, useStoreProducts } from '../api/offers';
import { PAID_BY_LABEL } from '../offer-text';

/**
 * التسويق والعروض › خصومات المنتجات (contract §8.4, §11 A15) [Layout ours]: a product's price before its
 * discount, struck through in the app with "وفر …", and who pays the difference [Owner, 2026-11-26].
 * The admin's only: a store's own product form has no discount.
 */
export function DiscountsPage() {
  const stores = useStores();
  const [storeId, setStoreId] = useState('');
  const products = useStoreProducts(storeId ? Number(storeId) : undefined);
  const discount = useSetDiscount();
  const [editing, setEditing] = useState<Product | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">خصومات المنتجات</h1>
      <div className="w-full sm:max-w-sm">
        <SelectField
          label="المتجر"
          value={storeId}
          options={[{ value: '', label: 'اختر متجراً' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
          onChange={setStoreId}
        />
      </div>

      {!storeId ? null : products.isPending || products.isError ? (
        <LoadState error={products.isError ? errorMessage(products.error) : undefined} onRetry={() => void products.refetch()} />
      ) : products.data.length === 0 ? (
        <EmptyState icon={Tag} title="لا توجد منتجات في هذا المتجر" />
      ) : (
        <DataTable
          label="خصومات المنتجات"
          rows={products.data}
          rowKey={(p) => p.id}
          columns={[
            { key: 'name', label: 'المنتج', value: (p) => p.name, render: (p) => <span className="font-semibold">{p.name}</span> },
            { key: 'price', label: 'السعر', kind: 'money', value: (p) => p.price, render: (p) => formatMoney(p.price) },
            { key: 'old', label: 'السعر قبل الخصم', kind: 'money', value: (p) => p.oldPrice, render: (p) => (p.oldPrice === null ? '—' : formatMoney(p.oldPrice)) },
            { key: 'paid-by', label: 'يتحمل الخصم', value: (p) => (p.oldPrice === null ? null : PAID_BY_LABEL[p.discountPaidBy]) },
            {
              key: 'actions',
              label: 'العمليات',
              render: (p) => (
                <div className="-my-1 flex gap-2">
                  <Button tone="soft" className="h-9 px-4" aria-label={`خصم ${p.name}`} onClick={() => setEditing(p)}>
                    خصم
                  </Button>
                  {p.oldPrice !== null ? (
                    <Button
                      tone="soft"
                      className="h-9 px-4"
                      aria-label={`إنهاء خصم ${p.name}`}
                      disabled={discount.isPending}
                      onClick={() => discount.mutate({ productId: p.id, oldPrice: null, paidBy: p.discountPaidBy })}
                    >
                      إنهاء
                    </Button>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}

      {editing ? <DiscountDialog product={editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function DiscountDialog({ product, onClose }: { product: Product; onClose: () => void }) {
  const discount = useSetDiscount();
  const [oldPrice, setOldPrice] = useState(product.oldPrice === null ? '' : String(product.oldPrice));
  const [paidBy, setPaidBy] = useState<PaidBy>(product.discountPaidBy);
  const [tooLow, setTooLow] = useState(false);
  const value = Number(oldPrice);

  const submit = () => {
    if (!(value > product.price)) {
      setTooLow(true);
      return;
    }
    discount.mutate({ productId: product.id, oldPrice: value, paidBy }, { onSuccess: onClose });
  };

  return (
    <Dialog title={`خصم ${product.name}`} onClose={onClose}>
      <p className="text-sm text-tw-ink-2">السعر الآن {formatMoney(product.price)}</p>
      <TextField
        label="السعر قبل الخصم (ج.م)"
        inputMode="decimal"
        value={oldPrice}
        onChange={(e) => {
          setTooLow(false);
          setOldPrice(e.target.value);
        }}
      />
      <SelectField label="يتحمل الخصم" value={paidBy} options={(['store', 'app'] as const).map((p) => ({ value: p, label: PAID_BY_LABEL[p] }))} onChange={setPaidBy} />
      {tooLow ? <ErrorLine>السعر قبل الخصم يجب أن يكون أعلى من السعر</ErrorLine> : null}
      {discount.isError ? <ErrorLine>{errorMessage(discount.error)}</ErrorLine> : null}
      <DialogActions ready={oldPrice.trim() !== ''} busy={discount.isPending} onSave={submit} onClose={onClose} />
    </Dialog>
  );
}
