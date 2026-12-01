'use client';

import {
  type AdminCoupon,
  COUPON,
  COUPON_AUDIENCE_LABELS,
  COUPON_PHONES_MAX,
  type CouponAudience,
  type CouponInput,
  type CouponKind,
  type CouponLinkResult,
  couponSummary,
  couponWarnings,
  type PaidBy,
  parsePhones,
} from '@tawsela/shared';
import { Bell, BellOff, ListOrdered, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, ErrorLine, IconButton, LoadState, SelectField, TextField } from '@/components/ui';
import { useStores } from '@/features/catalog/api/catalog';
import { useCouponCustomers, useCoupons, useLinkCustomers, useSaveCoupon, useUnlinkCustomer } from '../api/offers';
import { cairoDate, endOfCairoDay, PAID_BY_LABEL, startOfCairoDay } from '../offer-text';

const KIND_LABEL: Record<CouponKind, string> = { amount: 'مبلغ ثابت', percent: 'نسبة مئوية' };

/** Empty money fields are none; anything else must be a number. */
const amount = (text: string) => (text.trim() === '' ? null : Number(text));

/** /marketing/coupons/new and /marketing/coupons/[id] (D12): the add / edit page with its side summary. */
export function CouponFormPage({ couponId }: { couponId?: number }) {
  const coupons = useCoupons();
  if (couponId === undefined) return <CouponForm coupon={null} />;
  if (coupons.isPending || coupons.isError) return <LoadState error={coupons.isError ? errorMessage(coupons.error) : undefined} onRetry={() => void coupons.refetch()} />;
  const coupon = coupons.data.find((c) => c.id === couponId);
  if (!coupon) return <p className="text-tw-ink-2">الكوبون ده مش موجود.</p>;
  return <CouponForm key={coupon.id} coupon={coupon} />;
}

function CouponForm({ coupon }: { coupon: AdminCoupon | null }) {
  const router = useRouter();
  const stores = useStores();
  const save = useSaveCoupon();
  const link = useLinkCustomers();
  const phonesId = useId();
  const [code, setCode] = useState(coupon?.code ?? '');
  const [title, setTitle] = useState(coupon?.title ?? '');
  const [storeId, setStoreId] = useState(coupon?.storeId == null ? 'all' : String(coupon.storeId));
  const [kind, setKind] = useState<CouponKind>(coupon?.kind ?? 'amount');
  const [value, setValue] = useState(coupon ? String(coupon.value) : '');
  const [maxDiscount, setMaxDiscount] = useState(coupon?.maxDiscount == null ? '' : String(coupon.maxDiscount));
  const [minOrder, setMinOrder] = useState(coupon ? String(coupon.minOrder) : '');
  const [startsOn, setStartsOn] = useState(cairoDate(coupon?.startsAt ?? null));
  const [endsOn, setEndsOn] = useState(cairoDate(coupon?.endsAt ?? null));
  const [perCustomer, setPerCustomer] = useState(String(coupon?.perCustomer ?? 1));
  const [totalLimit, setTotalLimit] = useState(coupon?.totalLimit == null ? '' : String(coupon.totalLimit));
  const [paidBy, setPaidBy] = useState<PaidBy>(coupon?.paidBy ?? 'app');
  const [audience, setAudience] = useState<CouponAudience>(coupon?.audience ?? 'all');
  const [phones, setPhones] = useState('');
  const [linked, setLinked] = useState<CouponLinkResult | null>(null);
  const [saved, setSaved] = useState(false);

  const body: CouponInput = {
    code: code.trim(),
    title: title.trim(),
    storeId: storeId === 'all' ? null : Number(storeId),
    kind,
    value: Number(value),
    maxDiscount: kind === 'percent' ? amount(maxDiscount) : null,
    minOrder: amount(minOrder) ?? 0,
    startsAt: startOfCairoDay(startsOn),
    endsAt: endOfCairoDay(endsOn),
    perCustomer: Number(perCustomer),
    totalLimit: amount(totalLimit),
    paidBy,
    active: coupon?.active ?? true,
    audience,
  };
  // The numbers count only while the list is shown: switching the audience leaves them out.
  const pasted = audience === 'listed' ? parsePhones(phones) : { phones: [], invalid: [] };
  const tooMany = pasted.phones.length > COUPON_PHONES_MAX;
  // A typed optional field must be a number ("١٠٠" or "abc" would save as "no limit"); the cap counts
  // only while it is shown (a percentage), as it is sent.
  const numbers = [kind === 'percent' ? maxDiscount : '', minOrder, totalLimit].every((t) => amount(t) === null || Number.isFinite(amount(t)));
  const ready =
    body.code !== '' &&
    body.title !== '' &&
    body.value > 0 &&
    numbers &&
    (body.totalLimit === null || Number.isInteger(body.totalLimit)) &&
    Number.isInteger(body.perCustomer) &&
    body.perCustomer >= 1 &&
    !tooMany;
  const unit = kind === 'percent' ? '%' : 'ج.م';
  const storeName = storeId === 'all' ? null : ((stores.data ?? []).find((s) => String(s.id) === storeId)?.name ?? null);
  const summary = couponSummary({ ...body, storeName, endsOn });
  const warnings = couponWarnings({ ...body, customers: (coupon?.customers ?? 0) + pasted.phones.length });

  // A new code made on this page: a second "حفظ" (after the numbers failed to link) changes it, not makes it again.
  const [madeId, setMadeId] = useState<number | null>(null);

  const submit = () => {
    setSaved(false);
    setLinked(null);
    save.mutate(
      { ...body, id: coupon?.id ?? madeId ?? undefined },
      {
        onSuccess: (made) => {
          setMadeId(made.id);
          setSaved(true);
          const done = () => {
            if (!coupon) router.replace(`/marketing/coupons/${made.id}`);
          };
          if (!pasted.phones.length && !pasted.invalid.length) return done();
          link.mutate(
            { id: made.id, text: phones },
            {
              onSuccess: (result) => {
                setLinked(result);
                setPhones('');
                done();
              },
            },
          );
        },
      },
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{coupon ? `تعديل ${coupon.code}` : 'إضافة كوبون'}</h1>
        <div className="flex items-center gap-4 text-sm font-semibold">
          {coupon ? (
            <Link href={`/marketing/coupons/${coupon.id}/orders`} className="flex items-center gap-1 text-tw hover:underline">
              <ListOrdered className="size-4" aria-hidden />
              طلبات الكوبون
            </Link>
          ) : null}
          <Link href="/marketing/coupons" className="text-tw-ink-2 hover:text-tw">
            رجوع للكوبونات
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-6 rounded-2xl border border-tw-line bg-white p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="الكود" maxLength={COUPON.codeMaxLength} value={code} onChange={(e) => setCode(e.target.value)} dir="auto" />
            <TextField label="الاسم" maxLength={COUPON.titleMaxLength} value={title} onChange={(e) => setTitle(e.target.value)} />
            <SelectField
              label="المتجر"
              value={storeId}
              options={[{ value: 'all', label: 'كل المتاجر' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
              onChange={setStoreId}
            />
            <SelectField label="نوع الخصم" value={kind} options={(['amount', 'percent'] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} onChange={setKind} />
            <TextField label={`قيمة الخصم (${unit})`} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
            {kind === 'percent' ? (
              <TextField label="أقصى خصم (ج.م)" inputMode="decimal" placeholder="بدون حد" value={maxDiscount} onChange={(e) => setMaxDiscount(e.target.value)} />
            ) : null}
            <TextField label="الحد الأدنى للطلب (ج.م)" inputMode="decimal" placeholder="0" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
            <TextField label="يبدأ من (اختياري)" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
            <TextField label="صالح حتى" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
            <TextField label="مرات الاستخدام لكل عميل" inputMode="numeric" value={perCustomer} onChange={(e) => setPerCustomer(e.target.value)} />
            <TextField label="الحد الإجمالي للاستخدام" inputMode="numeric" placeholder="بدون حد" value={totalLimit} onChange={(e) => setTotalLimit(e.target.value)} />
            <SelectField label="يتحمل الخصم" value={paidBy} options={(['app', 'store'] as const).map((p) => ({ value: p, label: PAID_BY_LABEL[p] }))} onChange={setPaidBy} />
            <SelectField
              label="مين يقدر يستخدمه"
              value={audience}
              options={(['all', 'new', 'listed'] as const).map((a) => ({ value: a, label: COUPON_AUDIENCE_LABELS[a] }))}
              onChange={setAudience}
            />
          </div>
          {audience === 'new' ? <p className="text-sm text-tw-ink-2">العميل الجديد هو اللي لسه ما استلمش ولا طلب.</p> : null}
          {audience === 'listed' ? (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={phonesId} className="text-sm font-medium text-tw-ink">
                أرقام العملاء
              </label>
              <textarea
                id={phonesId}
                rows={5}
                value={phones}
                onChange={(e) => setPhones(e.target.value)}
                placeholder="الصق الأرقام من Excel أو واتساب، رقم في كل سطر"
                className="rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
                dir="ltr"
              />
              <p className={`text-xs ${tooMany ? 'text-tw-danger' : 'text-tw-ink-2'}`}>
                {pasted.phones.length} رقم صحيح{pasted.invalid.length ? `، ${pasted.invalid.length} مش رقم موبايل` : ''}. لحد {COUPON_PHONES_MAX} رقم في المرة.
              </p>
            </div>
          ) : null}
          {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
          {link.isError ? <ErrorLine>{errorMessage(link.error)}</ErrorLine> : null}
          {linked ? (
            <div role="status" className="flex flex-col gap-1 rounded-xl bg-tw-50 p-3 text-sm">
              <p>
                اتربط {linked.added} عميل.{linked.already ? ` ${linked.already} كانوا مربوطين قبل كده.` : ''}
              </p>
              {linked.unknown.length ? <p className="text-tw-danger">أرقام مالهاش حساب: {linked.unknown.join('، ')}</p> : null}
              {linked.invalid.length ? <p className="text-tw-danger">مش أرقام موبايل: {linked.invalid.join('، ')}</p> : null}
            </div>
          ) : null}
          {saved && !linked ? (
            <p role="status" className="text-sm text-tw-ok">
              اتحفظ.
            </p>
          ) : null}
          <div>
            <Button disabled={!ready} loading={save.isPending || link.isPending} onClick={submit}>
              حفظ
            </Button>
          </div>
        </div>

        <aside aria-label="ملخص الكوبون" className="flex h-fit flex-col gap-3 rounded-2xl border border-tw-line bg-white p-5 lg:sticky lg:top-6">
          <h2 className="text-lg font-bold">الملخص</h2>
          <p className="font-semibold" dir="auto">
            {body.code || 'الكود'} <span className="font-normal text-tw-ink-2">{body.title}</span>
          </p>
          <ul className="flex list-disc flex-col gap-1 ps-5 text-sm leading-6">
            {summary.map((line) => (
              <li key={line}>{line}</li>
            ))}
            {audience === 'listed' ? <li>{coupon ? `${coupon.customers} مربوطين، و${pasted.phones.length} رقم في الخانة` : `${pasted.phones.length} رقم في الخانة`}</li> : null}
          </ul>
          {warnings.length ? (
            <div className="rounded-xl bg-tw-danger/10 p-3 text-sm text-tw-danger">
              <p className="font-semibold">ناقص:</p>
              <ul className="list-disc ps-5">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </aside>
      </div>

      {coupon ? <LinkedCustomers coupon={coupon} /> : null}
    </div>
  );
}

/** The customers linked to a saved code, each with the 🔔 and a remove. */
function LinkedCustomers({ coupon }: { coupon: AdminCoupon }) {
  const customers = useCouponCustomers(coupon.id);
  const unlink = useUnlinkCustomer();
  if (coupon.audience !== 'listed' && !coupon.customers) return null;
  return (
    <section aria-labelledby="coupon-linked" className="flex flex-col gap-3">
      <h2 id="coupon-linked" className="text-lg font-bold">
        العملاء المربوطين ({coupon.customers})
      </h2>
      {customers.isPending || customers.isError ? (
        <LoadState error={customers.isError ? errorMessage(customers.error) : undefined} onRetry={() => void customers.refetch()} />
      ) : customers.data.length === 0 ? (
        <p className="text-sm text-tw-ink-2">مفيش عملاء مربوطين لسه. الصق أرقامهم فوق واحفظ.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {unlink.isError ? <ErrorLine>{errorMessage(unlink.error)}</ErrorLine> : null}
          <DataTable
            label="العملاء المربوطين"
            rows={customers.data}
            rowKey={(c) => c.id}
            columns={[
              { key: 'name', label: 'الاسم', value: (c) => c.name, render: (c) => <span className="font-semibold">{c.name}</span> },
              {
                key: 'notify',
                label: '🔔',
                value: (c) => (c.canNotify ? 1 : 0),
                render: (c) =>
                  c.canNotify ? (
                    <Bell role="img" aria-label="يوصله إشعارات" className="size-4 text-tw-ok" />
                  ) : (
                    <BellOff role="img" aria-label="لا يوصله إشعارات" className="size-4 text-tw-ink-2" />
                  ),
              },
              { key: 'phone', label: 'رقم الموبايل', value: (c) => c.phone, render: (c) => <span dir="ltr">{c.phone}</span> },
              { key: 'used', label: 'استخدمه', kind: 'number', value: (c) => c.used },
              {
                key: 'actions',
                label: 'العمليات',
                render: (c) => (
                  <IconButton label={`شيل ${c.name}`} disabled={unlink.isPending} onClick={() => unlink.mutate({ id: coupon.id, userId: c.id })}>
                    <Trash2 className="size-4" aria-hidden />
                  </IconButton>
                ),
              },
            ]}
          />
        </div>
      )}
    </section>
  );
}
