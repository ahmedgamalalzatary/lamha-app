'use client';

import { type AdminOrder, type OrderEditForm, type OrderEditInput, type OrderEditMoney, type OrderEditResult, type Product, formatMoney, unitPrice } from '@tawsela/shared';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ConfirmDialog, Dialog, ErrorLine, IconButton, LoadState, SelectField, TextField } from '@/components/ui';
import { useStoreProducts } from '@/features/offers/api/offers';
import { useEditOrder, useOrderEditForm, useOrderEditPreview } from '../api/orders';

/** A line in the form: one already on the order (lineId) or a product added now. */
interface DraftLine {
  key: string;
  lineId?: number;
  productId?: number;
  optionIds?: number[];
  name: string;
  options: string[];
  unitPrice: number;
  quantity: number;
  note: string;
}

type FeeMode = 'keep' | 'manual' | 'auto';
type TimeMode = 'keep' | 'now' | 'at';

const QUANTITY_MAX = 99;
const money = (n: number) => formatMoney(n, 'ar');
const toNumber = (text: string) => (text.trim() === '' ? NaN : Number(text));
const isMoney = (n: number) => Number.isFinite(n) && n >= 0 && Math.round(n * 100) === n * 100;

/** "HH:MM" in Cairo, of an ISO time. */
const cairoHhmm = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' });

/** Today at "HH:MM" in Cairo, as an ISO time. */
function cairoTodayAt(hhmm: string): string {
  const now = new Date();
  const day = now.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const zone = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', timeZoneName: 'longOffset' }).formatToParts(now).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT+02:00';
  return new Date(`${day}T${hhmm}:00${zone.replace('GMT', '') || '+00:00'}`).toISOString();
}

/** Waits for typing to pause before the preview asks the server. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  const text = JSON.stringify(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
    // The value is compared by its JSON, so a new object with the same content waits for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ms]);
  return settled;
}

/** C2 تعديل الطلب: loads the form, then the editor. */
export function OrderEditDialog({ order, onClose }: { order: AdminOrder; onClose: () => void }) {
  const form = useOrderEditForm(order.id);
  return (
    <Dialog title={`تعديل الطلب #${order.code}`} onClose={onClose} wide>
      {form.isPending || form.isError ? (
        <LoadState error={form.isError ? errorMessage(form.error) : undefined} onRetry={() => void form.refetch()} />
      ) : !form.data.editable ? (
        <p className="text-sm text-tw-danger">الطلب ده خلص أو اتلغى، مينفعش يتعدل.</p>
      ) : (
        <Editor order={order} form={form.data} onClose={onClose} />
      )}
    </Dialog>
  );
}

function Editor({ order, form, onClose }: { order: AdminOrder; form: OrderEditForm; onClose: () => void }) {
  const start = useMemo<DraftLine[]>(() => form.lines.map((l) => ({ key: `l${l.lineId}`, lineId: l.lineId, name: l.name, options: [...l.options, ...l.removedIngredients.map((r) => `بدون ${r}`)], unitPrice: l.unitPrice, quantity: l.quantity, note: l.note })), [form]);
  const [lines, setLines] = useState(start);
  const [address, setAddress] = useState(form.address ? { text: form.address.text, phone: form.address.phone, lat: String(form.address.lat), lng: String(form.address.lng) } : null);
  const [feeMode, setFeeMode] = useState<FeeMode>('keep');
  const [fee, setFee] = useState(String(form.deliveryFee));
  const [discount, setDiscount] = useState(String(form.adminDiscount));
  const [tip, setTip] = useState(String(form.tip));
  const [note, setNote] = useState(form.note);
  const [timeMode, setTimeMode] = useState<TimeMode>('keep');
  const [time, setTime] = useState(form.scheduledFor ? cairoHhmm(form.scheduledFor) : '');
  const [confirming, setConfirming] = useState(false);
  const save = useEditOrder();

  // Only what changed goes to the server; a number not typed right stops the preview.
  const built = useMemo((): { input: OrderEditInput | null; bad: string | null } => {
    const input: OrderEditInput = {};
    const same = lines.length === start.length && lines.every((l, i) => l.lineId !== undefined && l.lineId === start[i]!.lineId && l.quantity === start[i]!.quantity && l.note === start[i]!.note);
    if (form.hasLines && !same) {
      if (!lines.length) return { input: null, bad: 'الطلب لازم يفضل فيه صنف واحد على الأقل' };
      input.lines = lines.map((l) =>
        l.lineId !== undefined
          ? { lineId: l.lineId, quantity: l.quantity, note: l.note.trim() }
          : { productId: l.productId!, quantity: l.quantity, optionIds: l.optionIds ?? [], removedIngredientIds: [], note: l.note.trim() },
      );
    }
    if (address && form.address) {
      const lat = toNumber(address.lat);
      const lng = toNumber(address.lng);
      if (!(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return { input: null, bad: 'خط العرض أو الطول غلط' };
      if (address.text !== form.address.text || address.phone !== form.address.phone || lat !== form.address.lat || lng !== form.address.lng) {
        if (!address.text.trim() || !address.phone.trim()) return { input: null, bad: 'العنوان والموبايل مطلوبين' };
        input.address = { text: address.text.trim(), phone: address.phone.trim(), lat, lng };
      }
    }
    if (feeMode === 'auto') input.deliveryFee = null;
    if (feeMode === 'manual') {
      const n = toNumber(fee);
      if (!isMoney(n)) return { input: null, bad: 'سعر التوصيل غلط' };
      input.deliveryFee = n;
    }
    const d = toNumber(discount);
    if (!isMoney(d)) return { input: null, bad: 'الخصم غلط' };
    if (d !== form.adminDiscount) input.adminDiscount = d;
    const t = toNumber(tip);
    if (!Number.isInteger(t) || t < 0) return { input: null, bad: 'الإكرامية لازم تكون رقم صحيح' };
    if (t !== form.tip) input.tip = t;
    if (note !== form.note) input.note = note;
    if (timeMode === 'now') input.scheduledFor = null;
    if (timeMode === 'at') {
      if (!/^\d{2}:\d{2}$/.test(time)) return { input: null, bad: 'اختار ميعاد التوصيل' };
      input.scheduledFor = cairoTodayAt(time);
    }
    return { input: Object.keys(input).length ? input : null, bad: null };
  }, [lines, start, address, feeMode, fee, discount, tip, note, timeMode, time, form]);

  const settled = useSettled(built.input);
  const preview = useOrderEditPreview(order.id, settled);
  const result = settled ? preview.data : undefined;
  const fresh = JSON.stringify(settled) === JSON.stringify(built.input) && !preview.isFetching;

  const setLine = (key: string, change: Partial<DraftLine>) => setLines((all) => all.map((l) => (l.key === key ? { ...l, ...change } : l)));

  return (
    <div className="flex flex-col gap-5">
      {form.hasLines ? (
        <section className="flex flex-col gap-2">
          <h3 className="font-semibold">الأصناف</h3>
          {lines.map((l) => (
            <div key={l.key} className="flex flex-wrap items-center gap-3 rounded-xl bg-tw-surface px-3 py-2 text-sm">
              <div className="min-w-40 flex-1">
                <p className="font-semibold">
                  {l.name}
                  {l.lineId === undefined ? <span className="ms-2 text-xs text-tw-700">جديد</span> : null}
                </p>
                {l.options.length ? <p className="text-xs text-tw-ink-2">{l.options.join('، ')}</p> : null}
              </div>
              <div className="flex items-center gap-1">
                <IconButton label={`أقل من ${l.name}`} disabled={l.quantity <= 1} onClick={() => setLine(l.key, { quantity: l.quantity - 1 })}>
                  <Minus className="size-4" aria-hidden />
                </IconButton>
                <span className="w-6 text-center font-semibold" aria-label={`كمية ${l.name}`}>
                  {l.quantity}
                </span>
                <IconButton label={`أكتر من ${l.name}`} disabled={l.quantity >= QUANTITY_MAX} onClick={() => setLine(l.key, { quantity: l.quantity + 1 })}>
                  <Plus className="size-4" aria-hidden />
                </IconButton>
              </div>
              <span className="w-24 text-end">{money(l.unitPrice * l.quantity)}</span>
              <input
                aria-label={`ملاحظة ${l.name}`}
                placeholder="ملاحظة"
                value={l.note}
                maxLength={120}
                onChange={(e) => setLine(l.key, { note: e.target.value })}
                className="h-9 w-40 rounded-lg bg-tw-input px-3 text-sm outline-none"
              />
              <IconButton label={`شيل ${l.name}`} onClick={() => setLines((all) => all.filter((x) => x.key !== l.key))}>
                <Trash2 className="size-4" aria-hidden />
              </IconButton>
            </div>
          ))}
          <AddProduct storeId={form.storeId} onAdd={(line) => setLines((all) => [...all, line])} />
        </section>
      ) : (
        <p className="text-sm text-tw-ink-2">طلب صيدلية أو ابعت أي حاجة: مالوش أصناف تتعدل.</p>
      )}

      {address ? (
        <section className="grid gap-3 sm:grid-cols-2">
          <h3 className="font-semibold sm:col-span-2">العنوان</h3>
          <TextField label="العنوان" value={address.text} maxLength={600} onChange={(e) => setAddress({ ...address, text: e.target.value })} />
          <TextField label="الموبايل" dir="ltr" value={address.phone} maxLength={20} onChange={(e) => setAddress({ ...address, phone: e.target.value })} />
          <TextField label="خط العرض (lat)" dir="ltr" inputMode="decimal" value={address.lat} onChange={(e) => setAddress({ ...address, lat: e.target.value })} />
          <TextField label="خط الطول (lng)" dir="ltr" inputMode="decimal" value={address.lng} onChange={(e) => setAddress({ ...address, lng: e.target.value })} />
          <p className="text-xs text-tw-ink-2 sm:col-span-2">لو المكان اتغير، سعر التوصيل بيتحسب تاني من المسافة.</p>
        </section>
      ) : null}

      <section className="grid gap-3 sm:grid-cols-2">
        <h3 className="font-semibold sm:col-span-2">الحساب</h3>
        {order.mode === 'delivery' ? (
          <>
            <SelectField<FeeMode>
              label="سعر التوصيل"
              value={feeMode}
              options={[
                { value: 'keep', label: `زي ما هو (${money(form.deliveryFee)})` },
                { value: 'manual', label: 'سعر يدوي' },
                { value: 'auto', label: 'احسبه تاني من المسافة' },
              ]}
              onChange={setFeeMode}
            />
            {feeMode === 'manual' ? <TextField label="سعر التوصيل اليدوي" dir="ltr" inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} /> : <div />}
          </>
        ) : null}
        <TextField label="خصم (على حساب التطبيق)" dir="ltr" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} />
        {form.tipAllowed ? <TextField label="إكرامية الطيار" dir="ltr" inputMode="numeric" value={tip} onChange={(e) => setTip(e.target.value)} /> : <div />}
        <SelectField<TimeMode>
          label="ميعاد التوصيل"
          value={timeMode}
          options={[
            { value: 'keep', label: `زي ما هو (${form.scheduledFor ? cairoHhmm(form.scheduledFor) : 'في أقرب وقت'})` },
            { value: 'now', label: 'في أقرب وقت' },
            { value: 'at', label: 'ميعاد النهارده' },
          ]}
          onChange={setTimeMode}
        />
        {timeMode === 'at' ? <TextField label="الساعة" type="time" dir="ltr" value={time} onChange={(e) => setTime(e.target.value)} /> : <div />}
        <div className="sm:col-span-2">
          <TextField label="ملاحظات العميل" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h3 className="font-semibold">قبل وبعد</h3>
        {built.bad ? <ErrorLine>{built.bad}</ErrorLine> : null}
        {settled && preview.isError ? <ErrorLine>{errorMessage(preview.error)}</ErrorLine> : null}
        <MoneyTable before={form.money} after={result?.after ?? null} />
        {result && (result.back.wallet > 0 || result.back.points > 0) ? <p className="text-sm text-tw-ok">{backText(result)}</p> : null}
        {!built.input && !built.bad ? <p className="text-sm text-tw-ink-2">مفيش تغيير لسه.</p> : null}
      </section>

      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-3">
        <Button disabled={!built.input || !result || !fresh || preview.isError} onClick={() => setConfirming(true)} className="flex-1">
          حفظ التعديل
        </Button>
        <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
          إلغاء
        </button>
      </div>
      {confirming && built.input && result ? (
        <ConfirmDialog
          title="تأكيد تعديل الطلب"
          message={`الإجمالي هيبقى ${money(result.after.total)} بدل ${money(result.before.total)}. ${backText(result)}${order.driver ? 'العميل والكابتن هيوصلهم إشعار' : 'العميل هيوصله إشعار'}${built.input.lines ? '، والمتجر هيرن عنده' : ''}.`}
          busy={save.isPending}
          onConfirm={() =>
            save.mutate(
              { orderId: order.id, input: built.input! },
              {
                onSuccess: onClose,
                onSettled: () => setConfirming(false),
              },
            )
          }
          onClose={() => setConfirming(false)}
        />
      ) : null}
    </div>
  );
}

const backText = (r: OrderEditResult) =>
  r.back.wallet > 0 || r.back.points > 0
    ? `هيرجع للعميل${r.back.wallet > 0 ? ` ${money(r.back.wallet)} في المحفظة` : ''}${r.back.wallet > 0 && r.back.points > 0 ? ' و' : ''}${r.back.points > 0 ? ` ${r.back.points} نقطة` : ''}. `
    : '';

const MONEY_ROWS: { key: keyof OrderEditMoney; label: string }[] = [
  { key: 'itemsTotal', label: 'الأصناف' },
  { key: 'deliveryFee', label: 'التوصيل' },
  { key: 'serviceFee', label: 'رسوم الخدمة' },
  { key: 'couponDiscount', label: 'خصم الكوبون' },
  { key: 'adminDiscount', label: 'خصم الإدارة' },
  { key: 'total', label: 'الإجمالي' },
  { key: 'walletPaid', label: 'من المحفظة' },
  { key: 'pointsPaid', label: 'بالنقاط' },
  { key: 'cashDue', label: 'كاش عند الاستلام' },
  { key: 'appShare', label: 'نصيب التطبيق' },
  { key: 'storeGets', label: 'للمتجر' },
  { key: 'driverFee', label: 'للكابتن' },
];

/** The money before the edit and, once the server worked it out, after. */
function MoneyTable({ before, after }: { before: OrderEditMoney; after: OrderEditMoney | null }) {
  const cell = (n: number | null) => (n === null ? '—' : money(n));
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-tw-ink-2">
          <th className="py-1 text-start font-medium" />
          <th className="py-1 text-end font-medium">قبل</th>
          <th className="py-1 text-end font-medium">بعد</th>
        </tr>
      </thead>
      <tbody>
        {MONEY_ROWS.map(({ key, label }) => {
          const changed = after !== null && after[key] !== before[key];
          return (
            <tr key={key} className={key === 'total' ? 'border-t border-tw-line font-semibold' : ''}>
              <th scope="row" className="py-1 text-start font-normal">
                {label}
              </th>
              <td className="py-1 text-end">{cell(before[key])}</td>
              <td className={`py-1 text-end ${changed ? 'font-semibold text-tw-700' : ''}`}>{after ? cell(after[key]) : '…'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** "إضافة صنف": one of the store's products, its choices and how many; priced today. */
function AddProduct({ storeId, onAdd }: { storeId: number; onAdd: (line: DraftLine) => void }) {
  const products = useStoreProducts(storeId);
  const [productId, setProductId] = useState('');
  const [chosen, setChosen] = useState<number[]>([]);
  const added = useRef(0);
  const list = (products.data ?? []).filter((p) => p.active);
  const product: Product | undefined = list.find((p) => String(p.id) === productId);
  const ready = product !== undefined && product.optionGroups.every((g) => !g.required || g.options.some((o) => chosen.includes(o.id)));

  const pickOne = (groupId: number, optionId: number | null) => {
    const group = product!.optionGroups.find((g) => g.id === groupId)!;
    const others = chosen.filter((id) => !group.options.some((o) => o.id === id));
    setChosen(optionId === null ? others : [...others, optionId]);
  };
  const toggle = (optionId: number, max: number, groupIds: number[]) => {
    if (chosen.includes(optionId)) return setChosen(chosen.filter((id) => id !== optionId));
    if (chosen.filter((id) => groupIds.includes(id)).length >= max) return;
    setChosen([...chosen, optionId]);
  };

  if (products.isError) return <ErrorLine>{errorMessage(products.error)}</ErrorLine>;
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-dashed border-tw-line p-3">
      <SelectField
        label="إضافة صنف"
        value={productId}
        options={[{ value: '', label: products.isPending ? 'جاري التحميل…' : 'اختار منتج' }, ...list.map((p) => ({ value: String(p.id), label: `${p.name} · ${money(p.price)}` }))]}
        onChange={(v) => {
          setProductId(v);
          setChosen([]);
        }}
      />
      {product?.optionGroups.map((g) =>
        g.maxChoices === 1 ? (
          <SelectField
            key={g.id}
            label={`${g.title}${g.required ? ' (مطلوب)' : ''}`}
            value={String(g.options.find((o) => chosen.includes(o.id))?.id ?? '')}
            options={[{ value: '', label: 'اختار' }, ...g.options.map((o) => ({ value: String(o.id), label: o.priceDelta ? `${o.name} (+${money(o.priceDelta)})` : o.name }))]}
            onChange={(v) => pickOne(g.id, v ? Number(v) : null)}
          />
        ) : (
          <fieldset key={g.id} className="flex flex-col gap-1 text-sm">
            <legend className="mb-1 font-medium">{`${g.title} (لحد ${g.maxChoices})${g.required ? ' (مطلوب)' : ''}`}</legend>
            {g.options.map((o) => (
              <label key={o.id} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="accent-tw"
                  checked={chosen.includes(o.id)}
                  onChange={() =>
                    toggle(
                      o.id,
                      g.maxChoices,
                      g.options.map((x) => x.id),
                    )
                  }
                />
                {o.priceDelta ? `${o.name} (+${money(o.priceDelta)})` : o.name}
              </label>
            ))}
          </fieldset>
        ),
      )}
      {product ? (
        <Button
          tone="soft"
          disabled={!ready}
          onClick={() => {
            const names = product.optionGroups.flatMap((g) => g.options.filter((o) => chosen.includes(o.id)).map((o) => o.name));
            added.current += 1;
            onAdd({ key: `n${added.current}`, productId: product.id, optionIds: chosen, name: product.name, options: names, unitPrice: unitPrice(product, chosen), quantity: 1, note: '' });
            setProductId('');
            setChosen([]);
          }}
        >
          {`إضافة ${product.name} · ${money(unitPrice(product, chosen))}`}
        </Button>
      ) : null}
    </div>
  );
}
