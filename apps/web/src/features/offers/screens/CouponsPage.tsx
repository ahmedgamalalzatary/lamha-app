'use client';

import { type AdminCoupon, COUPON_AUDIENCE_LABELS, COUPON_STATUS_LABELS, COUPON_STATUSES, type CouponAudience, type CouponStatus } from '@tawsela/shared';
import { AlertTriangle, BellRing, Copy, ListOrdered, Pencil, Ticket, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { ConfirmDialog, EmptyState, IconButton, LoadState, Pill, SelectField, Switch, Table } from '@/components/ui';
import { foldArabic } from '@/features/nav/admin-nav';
import { SendWindow } from '@/features/outreach/components/SendWindow';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { cairoDateTime } from '@/features/reports/components/ReportTable';
import { useCoupons, useDeleteCoupon, useSaveCoupon } from '../api/offers';
import { cairoDate, couponText, PAID_BY_LABEL } from '../offer-text';

const STATUS_TONE: Record<CouponStatus, 'ok' | 'danger' | 'muted'> = { active: 'ok', scheduled: 'muted', ended: 'danger', used_up: 'danger', off: 'muted' };

/** The code with its one-tap copy. */
function CodeCell({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };
  return (
    <td className="px-4 py-3">
      <div className="flex items-center gap-1">
        <span className="font-semibold" dir="auto">
          {code}
        </span>
        <IconButton label={`نسخ ${code}`} onClick={() => void copy()}>
          <Copy className="size-4" aria-hidden />
        </IconButton>
        {copied ? (
          <span role="status" className="text-xs text-tw-ok">
            اتنسخ
          </span>
        ) : null}
      </div>
    </td>
  );
}

/** "3 / 100" with a bar against the maximum; just the count with no limit. */
function Uses({ c }: { c: AdminCoupon }) {
  if (c.totalLimit === null) return <>{c.used}</>;
  const share = Math.min(100, Math.round((c.used / c.totalLimit) * 100));
  return (
    <div className="flex min-w-24 flex-col gap-1">
      <span>
        {c.used} / {c.totalLimit}
      </span>
      <div className="h-1.5 rounded-full bg-tw-input" aria-hidden>
        <div className="h-1.5 rounded-full bg-tw" style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

/**
 * التسويق والعروض › الكوبونات والقسائم, rebuilt (D12): summary cards, search and filters, each code's
 * status and what an incomplete one is missing, its uses against the maximum, its audience with the
 * linked customers, one-tap copy, and links to its add / edit page and its orders. D13: "تذكير" sends a
 * listed code's reminder through the send window, and its last reminder shows under its audience.
 */
export function CouponsPage() {
  const coupons = useCoupons();
  const save = useSaveCoupon();
  const remove = useDeleteCoupon();
  const [deleting, setDeleting] = useState<AdminCoupon | null>(null);
  const [reminding, setReminding] = useState<AdminCoupon | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<CouponStatus | 'all'>('all');
  const [audience, setAudience] = useState<CouponAudience | 'any'>('any');

  const list = useMemo(() => coupons.data ?? [], [coupons.data]);
  const shown = useMemo(() => {
    const query = foldArabic(q.trim());
    return list.filter(
      (c) =>
        (status === 'all' || c.status === status) &&
        (audience === 'any' || c.audience === audience) &&
        (!query || foldArabic(`${c.code} ${c.title}`).includes(query)),
    );
  }, [list, q, status, audience]);
  const count = (...s: CouponStatus[]) => list.filter((c) => s.includes(c.status)).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">الكوبونات والقسائم</h1>
        <Link href="/marketing/coupons/new" className="rounded-xl bg-tw px-5 py-2.5 text-sm font-semibold text-white hover:bg-tw-700">
          إضافة كوبون
        </Link>
      </div>

      {coupons.isPending || coupons.isError ? (
        <LoadState error={coupons.isError ? errorMessage(coupons.error) : undefined} onRetry={() => void coupons.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon={Ticket} title="لا توجد كوبونات بعد" />
      ) : (
        <>
          <KpiCards
            items={[
              { label: 'كل الكوبونات', value: list.length },
              { label: 'نشطة', value: count('active') },
              { label: 'منتهية أو مستنفدة', value: count('ended', 'used_up') },
              { label: 'متوقفة', value: count('off') },
              { label: 'مرات الاستخدام', value: list.reduce((n, c) => n + c.used, 0), hint: 'على طلبات لسه قايمة' },
              { label: 'إجمالي الخصم', value: list.reduce((n, c) => n + c.discountTotal, 0), kind: 'money' },
            ]}
          />
          <div className="flex flex-wrap items-end gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              بحث بالكود أو الاسم
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-11 w-64 rounded-xl bg-tw-input px-4 text-sm font-normal outline-none focus:ring-2 focus:ring-tw/40"
              />
            </label>
            <SelectField
              label="الحالة"
              value={status}
              options={[{ value: 'all' as const, label: 'كل الحالات' }, ...COUPON_STATUSES.map((s) => ({ value: s, label: COUPON_STATUS_LABELS[s] }))]}
              onChange={setStatus}
            />
            <SelectField
              label="الجمهور"
              value={audience}
              options={[{ value: 'any' as const, label: 'الكل' }, ...(['all', 'new', 'listed'] as const).map((a) => ({ value: a, label: COUPON_AUDIENCE_LABELS[a] }))]}
              onChange={setAudience}
            />
            <span className="pb-3 text-sm text-tw-ink-2">{shown.length} كوبون</span>
          </div>
          <Table headers={['الكود', 'الاسم', 'المتجر', 'الخصم', 'الجمهور', 'الحالة', 'الاستخدام', 'إجمالي الخصم', 'صالح حتى', 'مفعّل', '']}>
            {shown.map((c) => (
              <tr key={c.id} className="border-t border-tw-line">
                <CodeCell code={c.code} />
                <td className="px-4 py-3">{c.title}</td>
                <td className="px-4 py-3">{c.storeName ?? 'كل المتاجر'}</td>
                <td className="px-4 py-3">
                  {couponText(c)}
                  <span className="block text-xs text-tw-ink-2">يتحمله {PAID_BY_LABEL[c.paidBy]}</span>
                </td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {c.audience === 'listed' ? `${COUPON_AUDIENCE_LABELS.listed} (${c.customers})` : COUPON_AUDIENCE_LABELS[c.audience]}
                  {c.lastReminder ? (
                    <span className="block text-xs text-tw-ink-2">
                      آخر تذكير: <span dir="ltr">{cairoDateTime(c.lastReminder.at)}</span> · {c.lastReminder.count} عميل
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <Pill tone={STATUS_TONE[c.status]}>{COUPON_STATUS_LABELS[c.status]}</Pill>
                    {c.warnings.length ? (
                      <AlertTriangle role="img" aria-label={`ناقص: ${c.warnings.join('، ')}`} className="size-4 text-tw-danger">
                        <title>{c.warnings.join('، ')}</title>
                      </AlertTriangle>
                    ) : null}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <Uses c={c} />
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{`${c.discountTotal.toFixed(2)} ج.م`}</td>
                <td className="px-4 py-3 whitespace-nowrap" dir="ltr">
                  {cairoDate(c.endsAt) || '—'}
                </td>
                <td className="px-4 py-3">
                  <Switch label={`تفعيل ${c.code}`} checked={c.active} disabled={save.isPending} onChange={(active) => save.mutate({ id: c.id, active })} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex gap-1">
                    <Link href={`/marketing/coupons/${c.id}`} aria-label={`تعديل ${c.code}`} className="grid size-9 place-items-center rounded-lg text-tw-ink-2 hover:bg-tw-50 hover:text-tw">
                      <Pencil className="size-4" aria-hidden />
                    </Link>
                    <Link href={`/marketing/coupons/${c.id}/orders`} aria-label={`طلبات ${c.code}`} className="grid size-9 place-items-center rounded-lg text-tw-ink-2 hover:bg-tw-50 hover:text-tw">
                      <ListOrdered className="size-4" aria-hidden />
                    </Link>
                    {c.audience === 'listed' && c.status === 'active' && c.customers > 0 ? (
                      <IconButton label={`تذكير ${c.code}`} onClick={() => setReminding(c)}>
                        <BellRing className="size-4" aria-hidden />
                      </IconButton>
                    ) : null}
                    <IconButton label={`حذف ${c.code}`} onClick={() => setDeleting(c)}>
                      <Trash2 className="size-4" aria-hidden />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </>
      )}

      {reminding ? <SendWindow reminder={{ id: reminding.id, code: reminding.code }} onClose={() => setReminding(null)} /> : null}

      {deleting ? (
        <ConfirmDialog
          title="حذف الكوبون"
          message={`سيتوقف الكود ${deleting.code} عن العمل. الطلبات التي استخدمته تبقى كما هي.`}
          busy={remove.isPending}
          onClose={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
        />
      ) : null}
    </div>
  );
}
