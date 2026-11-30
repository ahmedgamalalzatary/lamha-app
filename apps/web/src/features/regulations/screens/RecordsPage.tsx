'use client';

import {
  cairoDay,
  DEFAULT_REPORT_PRESET,
  formatMoney,
  presetPeriod,
  RECORD_AUDIENCE_LABELS,
  RECORD_KIND_LABELS,
  type RecordAudience,
  type RecordKind,
  type ReportPeriod,
  type RewardRecord,
} from '@tawsela/shared';
import { Plus, Search } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Button, ConfirmDialog, ErrorLine, Pill, SelectField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { ExportButton } from '@/features/reports/components/ExportButton';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { useRecords, useRemoveRecord } from '../api/regulations';
import { RecordDetails, RecordDialog, when } from '../components/RecordDialogs';

const TITLE = 'المكافآت والمخالفات';

/** What the table and Excel show; the page adds the buttons. */
const COLUMNS: ReportColumn<RewardRecord>[] = [
  { key: 'id', label: 'الرقم', kind: 'number', value: (r) => r.id },
  { key: 'kind', label: 'النوع', value: (r) => RECORD_KIND_LABELS[r.kind], render: (r) => <Pill tone={r.kind === 'reward' ? 'ok' : 'danger'}>{RECORD_KIND_LABELS[r.kind]}</Pill> },
  { key: 'audience', label: 'لمين', value: (r) => RECORD_AUDIENCE_LABELS[r.audience] },
  { key: 'who', label: 'الاسم', value: (r) => r.who.name },
  { key: 'phone', label: 'الهاتف', value: (r) => r.who.phone },
  { key: 'regulation', label: 'اللائحة', value: (r) => r.regulation.name },
  { key: 'amount', label: 'المبلغ', kind: 'money', value: (r) => r.amount },
  { key: 'reason', label: 'السبب', value: (r) => r.reason },
  { key: 'notes', label: 'ملاحظات', value: (r) => r.notes },
  { key: 'order', label: 'الطلب', value: (r) => (r.order ? `#${r.order.code}` : null) },
  { key: 'ticket', label: 'الشكوى', value: (r) => (r.ticket ? `#${r.ticket.id}` : null) },
  { key: 'at', label: 'التاريخ', value: (r) => when(r.createdAt) },
];

const ALL = { value: '' as const, label: 'الكل' };

/**
 * المكافآت والمخالفات (D5) [Open: not in Tawsilty's captures; names and layout ours]: the rewards and
 * penalties added in the period, searched by phone, name, notes, regulation, record number or complaint
 * number (#12), and filtered by kind and who. The totals per user type, who has most penalties and the
 * regulations used most follow the same search.
 */
export function RecordsPage({ initialQuery = '' }: { initialQuery?: string }) {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const [query, setQuery] = useState(initialQuery);
  const [kind, setKind] = useState<RecordKind | ''>('');
  const [audience, setAudience] = useState<RecordAudience | ''>('');
  const q = useDeferredValue(query);
  const records = useRecords(period, { q, kind, audience });
  const remove = useRemoveRecord();
  const [editing, setEditing] = useState<RewardRecord | 'new' | null>(null);
  const [showing, setShowing] = useState<RewardRecord | null>(null);
  const [removing, setRemoving] = useState<RewardRecord | null>(null);
  const page = records.data;

  const columns: ReportColumn<RewardRecord>[] = [
    ...COLUMNS,
    {
      key: 'actions',
      label: 'العمليات',
      value: () => null,
      render: (r) => (
        <div className="flex items-center gap-2">
          <Button tone="soft" aria-label={`تفاصيل رقم ${r.id}`} onClick={() => setShowing(r)}>
            تفاصيل
          </Button>
          {r.settled ? (
            // D6: settled with the courier by التصفير: it stays as it was.
            <Pill tone="muted">اتصفّت</Pill>
          ) : (
            <>
              <Button tone="soft" aria-label={`تعديل رقم ${r.id}`} onClick={() => setEditing(r)}>
                تعديل
              </Button>
              <Button tone="soft" aria-label={`حذف رقم ${r.id}`} onClick={() => setRemoving(r)}>
                حذف
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{TITLE}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodPicker value={period} onChange={setPeriod} today={today} />
          <ExportButton title={TITLE} period={period} columns={COLUMNS} rows={page?.records ?? []} stale={records.isPlaceholderData} />
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            إضافة مكافأة أو مخالفة
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="flex h-12 w-full max-w-sm items-center gap-2 rounded-xl bg-tw-input px-3 focus-within:ring-2 focus-within:ring-tw/40">
          <Search className="size-4 shrink-0 text-tw-ink-2" aria-hidden />
          <input
            type="search"
            aria-label="بحث"
            placeholder="الهاتف، الاسم، الملاحظات، اللائحة، الرقم أو #الشكوى"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent text-sm outline-none"
          />
        </label>
        <SelectField label="النوع" value={kind} options={[ALL, { value: 'reward', label: 'مكافآت' }, { value: 'penalty', label: 'مخالفات' }]} onChange={setKind} />
        <SelectField label="لمين" value={audience} options={[ALL, { value: 'driver', label: 'المندوبين' }, { value: 'store', label: 'الموردين' }]} onChange={setAudience} />
      </div>

      {remove.isError ? <ErrorLine>{errorMessage(remove.error)}</ErrorLine> : null}
      <ReportBody query={records}>
        {page ? (
          <>
            <KpiCards
              items={[
                { label: 'مكافآت المندوبين', value: page.totals.driver.rewards, kind: 'money' },
                { label: 'مخالفات المندوبين', value: page.totals.driver.penalties, kind: 'money', hint: `${page.totals.driver.count} مكافأة ومخالفة` },
                { label: 'مكافآت الموردين', value: page.totals.store.rewards, kind: 'money' },
                { label: 'مخالفات الموردين', value: page.totals.store.penalties, kind: 'money', hint: `${page.totals.store.count} مكافأة ومخالفة` },
              ]}
            />
            <div className="grid items-start gap-6 lg:grid-cols-2">
              <Ranking
                id="rp-penalized"
                title="الأكثر مخالفات"
                empty="مفيش مخالفات في الفترة دي."
                rows={page.mostPenalized.map((p) => ({ key: `${p.audience}-${p.id}`, name: p.name, note: RECORD_AUDIENCE_LABELS[p.audience], value: `${p.count} · ${formatMoney(p.amount)}` }))}
              />
              <Ranking
                id="rp-used"
                title="اللوائح الأكثر استخداماً"
                empty="مفيش مكافآت ولا مخالفات في الفترة دي."
                rows={page.mostUsed.map((u) => ({ key: String(u.id), name: u.name, note: RECORD_KIND_LABELS[u.kind], value: `${u.uses} مرة` }))}
              />
            </div>
            <ReportTable columns={columns} rows={page.records} rowKey={(r) => r.id} />
          </>
        ) : null}
      </ReportBody>

      {editing ? <RecordDialog record={editing === 'new' ? null : editing} onClose={() => setEditing(null)} /> : null}
      {showing ? <RecordDetails record={showing} onClose={() => setShowing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title={`حذف رقم ${removing.id}`}
          message={`هتتحذف ${RECORD_KIND_LABELS[removing.kind]} ${formatMoney(removing.amount)} (${removing.reason}) على ${removing.who.name}، والفلوس بترجع زي ما كانت.`}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

function Ranking({ id, title, empty, rows }: { id: string; title: string; empty: string; rows: { key: string; name: string; note: string; value: string }[] }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 rounded-2xl border border-tw-line bg-white p-4">
      <h2 id={id} className="font-bold">
        {title}
      </h2>
      {rows.length ? (
        <ol aria-labelledby={id} className="flex flex-col gap-2 text-sm">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-3">
              <span>
                <span className="font-semibold">{r.name}</span> <span className="text-tw-ink-2">({r.note})</span>
              </span>
              <span className="font-semibold whitespace-nowrap">{r.value}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-tw-ink-2">{empty}</p>
      )}
    </section>
  );
}
