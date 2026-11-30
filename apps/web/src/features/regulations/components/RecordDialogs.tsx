'use client';

import {
  formatMoney,
  RECORD_AMOUNT_MAX,
  RECORD_AUDIENCE_LABELS,
  RECORD_AUDIENCES,
  RECORD_KIND_LABELS,
  RECORD_NOTES_LIMIT,
  RECORD_REASON_LIMIT,
  type RecordAudience,
  type RecordInput,
  recordProblem,
  type Regulation,
  type RewardRecord,
} from '@tawsela/shared';
import { useState } from 'react';
import { Button, Dialog, DialogActions, ErrorLine, SelectField, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useStores } from '@/features/catalog/api/catalog';
import { useDrivers } from '@/features/drivers/api/drivers';
import { useRegulations, useSaveRecord } from '../api/regulations';

const WHEN = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export const when = (iso: string) => WHEN.format(new Date(iso));

/** "#100005" or "100005" → the order id; "" is none; anything else is NaN. */
export function orderIdOf(text: string): number | undefined {
  const t = text.trim().replace(/^#/, '');
  if (!t) return undefined;
  return /^\d{6,}$/.test(t) ? Number(t) - 100000 : Number.NaN;
}

/** "#12" or "12" → the complaint's number; "" is none; anything else is NaN. */
export function ticketIdOf(text: string): number | undefined {
  const t = text.trim().replace(/^#/, '');
  if (!t) return undefined;
  return /^\d+$/.test(t) && Number(t) > 0 ? Number(t) : Number.NaN;
}

/**
 * إضافة / تعديل مكافأة أو مخالفة (D5): who (a courier or a supplier), the regulation (its default
 * amount fills in), the amount, the required reason, and optional notes, order and complaint.
 */
export function RecordDialog({ record, onClose }: { record: RewardRecord | null; onClose: () => void }) {
  const save = useSaveRecord();
  const regulations = useRegulations();
  const drivers = useDrivers();
  const stores = useStores();
  const [audience, setAudience] = useState<RecordAudience>(record?.audience ?? 'driver');
  const [who, setWho] = useState(record ? String(record.who.id) : '');
  const [regulationId, setRegulationId] = useState(record ? String(record.regulation.id) : '');
  const [amount, setAmount] = useState(record ? String(record.amount) : '');
  const [reason, setReason] = useState(record?.reason ?? '');
  const [notes, setNotes] = useState(record?.notes ?? '');
  const [order, setOrder] = useState(record?.order ? `#${record.order.code}` : '');
  const [ticket, setTicket] = useState(record?.ticket ? `#${record.ticket.id}` : '');

  // Active ones for who is picked, and the record's own even if it was suspended since.
  const offered = (regulations.data?.regulations ?? []).filter((r) => r.audience === audience && (r.active || r.id === record?.regulation.id));
  const people =
    audience === 'driver'
      ? (drivers.data ?? []).map((d) => ({ value: String(d.id), label: `${`${d.firstName} ${d.lastName}`.trim()} (${d.phone})` }))
      : (stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }));

  const pickAudience = (a: RecordAudience) => {
    setAudience(a);
    setWho('');
    setRegulationId('');
  };
  const pickRegulation = (id: string) => {
    const before = offered.find((r) => String(r.id) === regulationId);
    const next = offered.find((r) => String(r.id) === id);
    setRegulationId(id);
    // The default fills an empty amount, or replaces the last default the admin did not change.
    if (next && next.amount > 0 && (amount.trim() === '' || Number(amount) === before?.amount)) setAmount(String(next.amount));
  };

  const orderId = orderIdOf(order);
  const ticketId = ticketIdOf(ticket);
  const body: RecordInput = {
    regulationId: Number(regulationId),
    ...(audience === 'driver' ? { driverId: Number(who) } : { storeId: Number(who) }),
    amount: Number(amount),
    reason: reason.trim(),
    notes: notes.trim(),
    ...(orderId === undefined ? {} : { orderId }),
    ...(ticketId === undefined ? {} : { ticketId }),
  };
  const ready = who !== '' && regulationId !== '' && amount.trim() !== '' && recordProblem(body) === null && !Number.isNaN(orderId) && !Number.isNaN(ticketId);
  const choose = (label: string) => [{ value: '', label }];

  return (
    <Dialog title={record ? `تعديل رقم ${record.id}` : 'إضافة مكافأة أو مخالفة'} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField label="لمين" value={audience} options={RECORD_AUDIENCES.map((a) => ({ value: a, label: RECORD_AUDIENCE_LABELS[a] }))} onChange={pickAudience} />
        <SelectField label={audience === 'driver' ? 'المندوب' : 'المورد'} value={who} options={[...choose('اختار'), ...people]} onChange={setWho} />
      </div>
      <SelectField
        label="اللائحة"
        value={regulationId}
        options={[...choose(offered.length ? 'اختار' : 'مفيش لوائح فعالة، ضيف واحدة من اللوائح'), ...offered.map((r: Regulation) => ({ value: String(r.id), label: `${r.name} (${RECORD_KIND_LABELS[r.kind]})` }))]}
        onChange={pickRegulation}
      />
      <TextField label="المبلغ (ج.م)" type="number" min={0.01} max={RECORD_AMOUNT_MAX} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <TextField label="السبب" value={reason} maxLength={RECORD_REASON_LIMIT} onChange={(e) => setReason(e.target.value)} />
      <TextField label="ملاحظات (اختياري)" value={notes} maxLength={RECORD_NOTES_LIMIT} onChange={(e) => setNotes(e.target.value)} />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="رقم الطلب (اختياري)" value={order} onChange={(e) => setOrder(e.target.value)} dir="ltr" placeholder="#100005" />
        <TextField label="رقم الشكوى (اختياري)" value={ticket} onChange={(e) => setTicket(e.target.value)} dir="ltr" placeholder="#12" />
      </div>
      {record ? null : <p className="text-xs text-tw-ink-2">{audience === 'driver' ? 'المندوب بيوصله إشعار، وبتتحسب في فواتيري.' : 'شركاء المورد بيوصلهم إشعار، وبتتحسب في كشف الحساب.'}</p>}
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: record?.id ?? null, body }, { onSuccess: onClose })} />
    </Dialog>
  );
}

/** A record's details: everything it holds, who added it and when. */
export function RecordDetails({ record: r, onClose }: { record: RewardRecord; onClose: () => void }) {
  const rows: [string, string][] = [
    ['النوع', RECORD_KIND_LABELS[r.kind]],
    ['لمين', `${RECORD_AUDIENCE_LABELS[r.audience]}: ${r.who.name}${r.who.phone ? ` (${r.who.phone})` : ''}`],
    ['اللائحة', r.regulation.name],
    ['المبلغ', formatMoney(r.amount)],
    ['السبب', r.reason],
    ['ملاحظات', r.notes ?? '—'],
    ['الطلب', r.order ? `#${r.order.code}` : '—'],
    ['الشكوى', r.ticket ? `#${r.ticket.id}` : '—'],
    ['أضافها', r.by?.name ?? '—'],
    ['اتضافت', when(r.createdAt)],
    ['آخر تعديل', when(r.updatedAt)],
  ];
  return (
    <Dialog title={`مكافأة أو مخالفة رقم ${r.id}`} onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-semibold text-tw-ink-2">{label}</dt>
            <dd className="whitespace-pre-wrap">{value}</dd>
          </div>
        ))}
      </dl>
      <Button tone="soft" onClick={onClose}>
        إغلاق
      </Button>
    </Dialog>
  );
}
