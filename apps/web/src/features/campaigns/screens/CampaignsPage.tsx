'use client';

import { CAMPAIGN_BODY_LIMIT, CAMPAIGN_TITLE_LIMIT } from '@tawsela/shared';
import { BellRing } from 'lucide-react';
import { useId, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, EmptyState, ErrorLine, LoadState, SelectField, TextField } from '@/components/ui';
import { useZones } from '@/features/zones/api/zones';
import { useCampaigns, useSendCampaign } from '../api/campaigns';

const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });

/**
 * التسويق والعروض › الإشعارات التفاعلية (contract §11) [Open: not captured; layout ours]: a push and a
 * الإشعارات entry, sent now to every customer or to those with an address in one zone [Owner, 2026-11-25].
 */
export function CampaignsPage() {
  const zones = useZones();
  const campaigns = useCampaigns();
  const send = useSendCampaign();
  const bodyId = useId();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [zone, setZone] = useState('all');
  const [confirming, setConfirming] = useState(false);
  const [sentTo, setSentTo] = useState<number | null>(null);
  const ready = title.trim() !== '' && body.trim() !== '';
  const zoneName = zones.data?.find((z) => String(z.id) === zone)?.name;

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-2xl font-bold">الإشعارات التفاعلية</h1>

      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-4 sm:p-5">
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            label="العنوان"
            maxLength={CAMPAIGN_TITLE_LIMIT}
            value={title}
            onChange={(e) => {
              setSentTo(null);
              setTitle(e.target.value);
            }}
          />
          <SelectField
            label="إلى"
            value={zone}
            options={[{ value: 'all', label: 'كل العملاء' }, ...(zones.data ?? []).map((z) => ({ value: String(z.id), label: z.name }))]}
            onChange={setZone}
          />
        </div>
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
              setSentTo(null);
              setBody(e.target.value);
            }}
            className="rounded-xl bg-tw-input p-4 text-sm outline-none focus:ring-2 focus:ring-tw/40"
          />
        </div>
        {send.error ? <ErrorLine>{errorMessage(send.error)}</ErrorLine> : null}
        <div className="flex flex-wrap items-center gap-4">
          <Button disabled={!ready} className="min-w-40" onClick={() => setConfirming(true)}>
            إرسال
          </Button>
          {sentTo !== null ? (
            <p role="status" className="text-sm font-semibold text-tw-ok">
              تم الإرسال إلى {sentTo} عميل
            </p>
          ) : null}
        </div>
      </section>

      {confirming ? (
        <ConfirmDialog
          title="إرسال الإشعار"
          message={zone === 'all' ? 'سيصل الإشعار الآن إلى كل العملاء.' : `سيصل الإشعار الآن إلى عملاء منطقة ${zoneName ?? ''}.`}
          busy={send.isPending}
          onClose={() => setConfirming(false)}
          onConfirm={() =>
            send.mutate(
              { title: title.trim(), body: body.trim(), zoneId: zone === 'all' ? null : Number(zone) },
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
              { key: 'to', label: 'إلى', value: (c) => c.zone?.name ?? 'كل العملاء' },
              { key: 'recipients', label: 'عدد العملاء', kind: 'number', value: (c) => c.recipients },
              { key: 'by', label: 'أرسله', value: (c) => c.sentBy },
              { key: 'date', label: 'التاريخ', value: (c) => c.createdAt, render: (c) => <span dir="ltr">{when(c.createdAt)}</span> },
            ]}
          />
        )}
      </section>
    </div>
  );
}
