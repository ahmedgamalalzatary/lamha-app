'use client';

import {
  formatMoney,
  RECORD_AMOUNT_MAX,
  RECORD_AUDIENCE_LABELS,
  RECORD_AUDIENCES,
  RECORD_KIND_LABELS,
  RECORD_KINDS,
  type RecordAudience,
  type RecordKind,
  type Regulation,
  REGULATION_NAME_LIMIT,
  regulationProblem,
} from '@tawsela/shared';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Button, Dialog, DialogActions, ErrorLine, Pill, SelectField, Switch, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { useRegulations, useSaveRegulation } from '../api/regulations';

const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * المكافآت والمخالفات › اللوائح (D5) [Open: not in Tawsilty's captures; names and layout ours]: each
 * regulation, a reward or a penalty for couriers or suppliers with its default amount, active or
 * suspended. A used one keeps its kind and who it is for.
 */
export function RegulationsPage() {
  const regulations = useRegulations();
  const save = useSaveRegulation();
  const [editing, setEditing] = useState<Regulation | 'new' | null>(null);
  const page = regulations.data;

  const columns: ReportColumn<Regulation>[] = [
    { key: 'name', label: 'اللائحة', value: (r) => r.name },
    { key: 'kind', label: 'النوع', value: (r) => RECORD_KIND_LABELS[r.kind], render: (r) => <Pill tone={r.kind === 'reward' ? 'ok' : 'danger'}>{RECORD_KIND_LABELS[r.kind]}</Pill> },
    { key: 'audience', label: 'لمين', value: (r) => RECORD_AUDIENCE_LABELS[r.audience] },
    { key: 'amount', label: 'المبلغ الافتراضي', kind: 'money', value: (r) => (r.amount > 0 ? r.amount : null) },
    { key: 'active', label: 'الحالة', value: (r) => (r.active ? 'فعالة' : 'موقوفة'), render: (r) => <Pill tone={r.active ? 'ok' : 'muted'}>{r.active ? 'فعالة' : 'موقوفة'}</Pill> },
    { key: 'uses', label: 'مرات الاستخدام', kind: 'number', value: (r) => r.uses },
    { key: 'last', label: 'آخر استخدام', value: (r) => (r.lastUsedAt ? DATE.format(new Date(r.lastUsedAt)) : null) },
    {
      key: 'actions',
      label: 'العمليات',
      value: () => null,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Button tone="soft" aria-label={`تعديل ${r.name}`} onClick={() => setEditing(r)}>
            تعديل
          </Button>
          <Button
            tone="soft"
            aria-label={`${r.active ? 'إيقاف' : 'تفعيل'} ${r.name}`}
            loading={save.isPending && save.variables?.id === r.id}
            onClick={() => save.mutate({ id: r.id, body: { name: r.name, kind: r.kind, audience: r.audience, amount: r.amount, active: !r.active } })}
          >
            {r.active ? 'إيقاف' : 'تفعيل'}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">اللوائح</h1>
        <Button onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden />
          إضافة لائحة
        </Button>
      </div>
      {save.isError && editing === null ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <ReportBody query={regulations}>
        {page ? (
          <>
            <KpiCards
              items={[
                { label: 'مخالفات فعالة', value: page.cards.activePenalties },
                { label: 'مكافآت فعالة', value: page.cards.activeRewards },
                { label: 'موقوفة', value: page.cards.suspended },
                { label: 'لم تُستخدم', value: page.cards.neverUsed },
                { label: 'الأكثر استخداماً', kind: 'text', value: page.cards.mostUsed?.name ?? '—', hint: page.cards.mostUsed ? `${page.cards.mostUsed.uses} مرة` : undefined },
              ]}
            />
            <ReportTable columns={columns} rows={page.regulations} rowKey={(r) => r.id} />
          </>
        ) : null}
      </ReportBody>
      {editing ? <RegulationDialog regulation={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function RegulationDialog({ regulation, onClose }: { regulation: Regulation | null; onClose: () => void }) {
  const save = useSaveRegulation();
  const [name, setName] = useState(regulation?.name ?? '');
  const [kind, setKind] = useState<RecordKind>(regulation?.kind ?? 'penalty');
  const [audience, setAudience] = useState<RecordAudience>(regulation?.audience ?? 'driver');
  const [amount, setAmount] = useState(regulation && regulation.amount > 0 ? String(regulation.amount) : '');
  const [active, setActive] = useState(regulation?.active ?? true);
  const used = (regulation?.uses ?? 0) > 0;
  const body = { name: name.trim(), kind, audience, amount: amount.trim() === '' ? 0 : Number(amount), active };
  const ready = regulationProblem(body) === null;

  return (
    <Dialog title={regulation ? `تعديل ${regulation.name}` : 'إضافة لائحة'} onClose={onClose}>
      <TextField label="اسم اللائحة" value={name} maxLength={REGULATION_NAME_LIMIT} onChange={(e) => setName(e.target.value)} />
      {used ? (
        <p className="text-sm text-tw-ink-2">
          {RECORD_KIND_LABELS[kind]} لـ{RECORD_AUDIENCE_LABELS[audience]}: مستخدمة {regulation!.uses} مرة، فنوعها ولمين ثابتين.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <SelectField label="النوع" value={kind} options={RECORD_KINDS.map((k) => ({ value: k, label: RECORD_KIND_LABELS[k] }))} onChange={setKind} />
          <SelectField label="لمين" value={audience} options={RECORD_AUDIENCES.map((a) => ({ value: a, label: RECORD_AUDIENCE_LABELS[a] }))} onChange={setAudience} />
        </div>
      )}
      <TextField label="المبلغ الافتراضي (ج.م، اختياري)" type="number" min={0} max={RECORD_AMOUNT_MAX} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <p className="text-xs text-tw-ink-2">بيتكتب لوحده لما تختار اللائحة، وتقدر تغيّره. {body.amount > 0 && ready ? `(${formatMoney(body.amount)})` : 'من غيره بتكتب المبلغ كل مرة.'}</p>
      <Switch label="فعالة" checked={active} onChange={setActive} />
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: regulation?.id ?? null, body }, { onSuccess: onClose })} />
    </Dialog>
  );
}
