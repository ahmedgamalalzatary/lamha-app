'use client';

import { audienceProblem, CAMPAIGN_BODY_LIMIT, CAMPAIGN_LIMITS, CAMPAIGN_TITLE_LIMIT, type Campaign, type CampaignAudience, type CampaignAudienceKind, type CampaignStatus, type TopBy } from '@tawsela/shared';
import { BellRing, X } from 'lucide-react';
import { useEffect, useId, useMemo, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, EmptyState, ErrorLine, LoadState, SelectField, TextField } from '@/components/ui';
import { useStores } from '@/features/catalog/api/catalog';
import { useCustomers } from '@/features/customers/api/customers';
import { useStoreProducts } from '@/features/offers/api/offers';
import { useZones } from '@/features/zones/api/zones';
import { useCampaignPreview, useCampaigns, useSendCampaign } from '../api/campaigns';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/** The send's background progress, in the table's الحالة column. */
function statusText(campaign: Campaign): string {
  if (campaign.status === 'sending') return `بيتبعت ${campaign.delivered} من ${campaign.recipients}`;
  const labels: Record<CampaignStatus, string> = { queued: 'في الانتظار', sending: '', sent: 'اتبعت', failed: 'فشل' };
  return labels[campaign.status];
}
const cairoDay = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });

const KINDS: { value: CampaignAudienceKind; label: string }[] = [
  { value: 'all', label: 'كل العملاء' },
  { value: 'zone', label: 'منطقة' },
  { value: 'picked', label: 'عملاء مختارين' },
  { value: 'ordered_from_store', label: 'طلبوا من متجر' },
  { value: 'inactive', label: 'مطلبوش من فترة' },
  { value: 'top', label: 'أعلى العملاء' },
];

/** Waits for typing to pause before the count asks the server. */
function useSettled<T>(value: T, ms = 400): T {
  const [settled, setSettled] = useState(value);
  const text = JSON.stringify(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
    // Compared by its JSON: a new object with the same content waits for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, ms]);
  return settled;
}

/**
 * التسويق والعروض › الإشعارات التفاعلية (contract §11) [Open: not captured; layout ours]: a push and a
 * الإشعارات entry, sent now (D1) to an audience: everyone, a zone, picked customers, those who
 * ordered from a store, the inactive or the top customers; only customers with "العروض والخصومات"
 * on. A tap can open a store or one of its products.
 */
export function CampaignsPage() {
  const zones = useZones();
  const stores = useStores();
  const campaigns = useCampaigns();
  const send = useSendCampaign();
  const bodyId = useId();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<CampaignAudienceKind>('all');
  const [zone, setZone] = useState('');
  const [audienceStore, setAudienceStore] = useState('');
  const [picked, setPicked] = useState<{ id: number; name: string; phone: string }[]>([]);
  const [days, setDays] = useState('30');
  const [by, setBy] = useState<TopBy>('orders');
  const [from, setFrom] = useState(() => cairoDay(30));
  const [to, setTo] = useState(() => cairoDay(0));
  const [limit, setLimit] = useState('50');
  const [openStore, setOpenStore] = useState('');
  const [openProduct, setOpenProduct] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sentTo, setSentTo] = useState<number | null>(null);

  // The audience as the API takes it, or null while a field is missing or wrong.
  const audience = useMemo((): CampaignAudience | null => {
    const a: CampaignAudience | null =
      kind === 'all'
        ? { kind }
        : kind === 'zone'
          ? zone
            ? { kind, zoneId: Number(zone) }
            : null
          : kind === 'picked'
            ? { kind, userIds: picked.map((p) => p.id) }
            : kind === 'ordered_from_store'
              ? audienceStore
                ? { kind, storeId: Number(audienceStore) }
                : null
              : kind === 'inactive'
                ? { kind, days: Number(days) }
                : { kind, by, from, to, limit: Number(limit) };
    return a && audienceProblem(a) === null ? a : null;
  }, [kind, zone, picked, audienceStore, days, by, from, to, limit]);
  const settled = useSettled(audience);
  const preview = useCampaignPreview(settled);
  const reach = settled && JSON.stringify(settled) === JSON.stringify(audience) ? preview.data?.recipients : undefined;
  const ready = title.trim() !== '' && body.trim() !== '' && audience !== null && reach !== undefined && reach > 0;

  const storeOptions = (stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));
  const reset = () => setSentTo(null);

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-bold">الإشعارات التفاعلية</h1>

      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-4 sm:p-5">
        <TextField
          label="العنوان"
          maxLength={CAMPAIGN_TITLE_LIMIT}
          value={title}
          onChange={(e) => {
            reset();
            setTitle(e.target.value);
          }}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={bodyId} className="text-sm font-medium text-tw-ink">
            الرسالة
          </label>
          <textarea
            id={bodyId}
            rows={3}
            maxLength={CAMPAIGN_BODY_LIMIT}
            value={body}
            onChange={(e) => {
              reset();
              setBody(e.target.value);
            }}
            className="rounded-xl bg-tw-input p-4 text-sm outline-none focus:ring-2 focus:ring-tw/40"
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <SelectField<CampaignAudienceKind>
            label="إلى"
            value={kind}
            options={KINDS}
            onChange={(v) => {
              reset();
              setKind(v);
            }}
          />
          {kind === 'zone' ? (
            <SelectField label="المنطقة" value={zone} options={[{ value: '', label: 'اختار' }, ...(zones.data ?? []).map((z) => ({ value: String(z.id), label: z.name }))]} onChange={setZone} />
          ) : kind === 'ordered_from_store' ? (
            <SelectField label="المتجر" value={audienceStore} options={[{ value: '', label: 'اختار' }, ...storeOptions]} onChange={setAudienceStore} />
          ) : kind === 'inactive' ? (
            <TextField label="مطلبوش من كام يوم" dir="ltr" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
          ) : (
            <div />
          )}
        </div>
        {kind === 'picked' ? <PickCustomers picked={picked} onChange={setPicked} /> : null}
        {kind === 'top' ? (
          <div className="grid gap-4 md:grid-cols-4">
            <SelectField<TopBy>
              label="حسب"
              value={by}
              options={[
                { value: 'orders', label: 'عدد الطلبات' },
                { value: 'spent', label: 'الصرف' },
              ]}
              onChange={setBy}
            />
            <TextField label="من يوم" type="date" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} />
            <TextField label="ليوم" type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} />
            <TextField label={`عدد العملاء (لحد ${CAMPAIGN_LIMITS.top})`} dir="ltr" inputMode="numeric" value={limit} onChange={(e) => setLimit(e.target.value)} />
          </div>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2">
          <SelectField
            label="لما يدوس عليه يفتح"
            value={openStore}
            options={[{ value: '', label: 'ولا حاجة' }, ...storeOptions]}
            onChange={(v) => {
              setOpenStore(v);
              setOpenProduct('');
            }}
          />
          {openStore ? <ProductPick storeId={Number(openStore)} value={openProduct} onChange={setOpenProduct} /> : <div />}
        </div>

        <p role="status" className="text-sm font-semibold">
          {audience === null
            ? 'كمّل اختيار العملاء'
            : preview.isError
              ? <span className="text-tw-danger">{errorMessage(preview.error)}</span>
              : reach === undefined
                ? 'بنحسب…'
                : `سيصل إلى ${reach} عميل (اللي مفعّلين العروض والخصومات بس)`}
        </p>
        {send.error ? <ErrorLine>{errorMessage(send.error)}</ErrorLine> : null}
        <div className="flex flex-wrap items-center gap-4">
          <Button disabled={!ready} className="min-w-40" onClick={() => setConfirming(true)}>
            إرسال
          </Button>
          {sentTo !== null ? (
            <p role="status" className="text-sm font-semibold text-tw-ok">
              بيتبعت لـ {sentTo} عميل في الخلفية — تقدر تتابعه في الجدول تحت
            </p>
          ) : null}
        </div>
      </section>

      {confirming && audience ? (
        <ConfirmDialog
          title="إرسال الإشعار"
          message={`سيصل الإشعار الآن إلى ${reach ?? 0} عميل.`}
          busy={send.isPending}
          onClose={() => setConfirming(false)}
          onConfirm={() =>
            send.mutate(
              {
                title: title.trim(),
                body: body.trim(),
                audience,
                storeId: openStore ? Number(openStore) : null,
                productId: openProduct ? Number(openProduct) : null,
              },
              {
                onSuccess: (sent) => {
                  setSentTo(sent.recipients);
                  setTitle('');
                  setBody('');
                },
                onSettled: () => setConfirming(false),
              },
            )
          }
        />
      ) : null}

      <section className="flex flex-col gap-4">
        <h2 className="text-lg font-bold">الإشعارات المرسلة</h2>
        {campaigns.isPending || campaigns.isError ? (
          <LoadState error={campaigns.isError ? errorMessage(campaigns.error) : undefined} onRetry={() => void campaigns.refetch()} />
        ) : campaigns.data.length === 0 ? (
          <EmptyState icon={BellRing} title="لم يتم إرسال إشعارات بعد" />
        ) : (
          <DataTable
            label="الإشعارات المرسلة"
            rows={campaigns.data}
            rowKey={(c) => c.id}
            columns={[
              { key: 'title', label: 'العنوان', value: (c) => c.title, render: (c) => <span className="font-semibold">{c.title}</span> },
              { key: 'body', label: 'الرسالة', wrap: true, value: (c) => c.body },
              { key: 'to', label: 'إلى', value: (c) => c.audience },
              { key: 'opens', label: 'يفتح', value: (c) => (c.opens ? (c.opens.product ? `${c.opens.store.name} › ${c.opens.product.name}` : c.opens.store.name) : null) },
              { key: 'recipients', label: 'عدد العملاء', kind: 'number', value: (c) => c.recipients },
              { key: 'status', label: 'الحالة', value: statusText },
              { key: 'by', label: 'أرسله', value: (c) => c.sentBy },
              { key: 'date', label: 'التاريخ', value: (c) => c.createdAt, render: (c) => <span dir="ltr">{when(c.createdAt)}</span> },
            ]}
          />
        )}
      </section>
    </div>
  );
}

/** One of the store's products, or the store page itself. */
function ProductPick({ storeId, value, onChange }: { storeId: number; value: string; onChange: (v: string) => void }) {
  const products = useStoreProducts(storeId);
  return (
    <SelectField
      label="منتج (اختياري)"
      value={value}
      options={[{ value: '', label: products.isPending ? 'جاري التحميل…' : 'صفحة المتجر' }, ...(products.data ?? []).filter((p) => p.active).map((p) => ({ value: String(p.id), label: p.name }))]}
      onChange={onChange}
    />
  );
}

/** "عملاء مختارين": search by name or phone, add, remove. */
function PickCustomers({ picked, onChange }: { picked: { id: number; name: string; phone: string }[]; onChange: (p: { id: number; name: string; phone: string }[]) => void }) {
  const [q, setQ] = useState('');
  const settled = useSettled(q);
  const found = useCustomers(settled.trim().length >= 2 ? settled : '');
  const results = settled.trim().length >= 2 ? (found.data ?? []).filter((c) => !picked.some((p) => p.id === c.id)).slice(0, 8) : [];
  return (
    <div className="flex flex-col gap-3">
      <TextField label="دوّر على عميل بالاسم أو الموبايل" value={q} onChange={(e) => setQ(e.target.value)} />
      {results.length ? (
        <ul className="flex flex-col gap-1" aria-label="نتايج البحث">
          {results.map((c) => (
            <li key={c.id} className="flex items-center gap-3 rounded-lg bg-tw-surface px-3 py-2 text-sm">
              <span className="flex-1 font-semibold">{c.name}</span>
              <span dir="ltr" className="text-tw-ink-2">
                {c.phone}
              </span>
              <Button tone="soft" disabled={picked.length >= CAMPAIGN_LIMITS.picked} onClick={() => onChange([...picked, { id: c.id, name: c.name, phone: c.phone }])}>
                إضافة
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {picked.length ? (
        <div className="flex flex-wrap gap-2" aria-label="العملاء المختارين">
          {picked.map((p) => (
            <span key={p.id} className="flex items-center gap-1 rounded-full bg-tw-50 py-1 ps-3 pe-1 text-sm">
              {p.name}
              <button type="button" aria-label={`شيل ${p.name}`} onClick={() => onChange(picked.filter((x) => x.id !== p.id))} className="rounded-full p-1 hover:bg-tw-100">
                <X className="size-3.5" aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="text-sm text-tw-ink-2">لسه مفيش عملاء مختارين.</p>
      )}
    </div>
  );
}
