'use client';

import {
  BAND_SIDE_LABELS,
  BAND_SIDES,
  type BandSide,
  cairoDay,
  DEFAULT_REPORT_PRESET,
  filterTicketRows,
  presetPeriod,
  type ReportPeriod,
  TICKET_BAND_SCALE,
  TICKET_MEASURE_LABELS,
  TICKET_MEASURES,
  TICKET_STATUS_LABELS,
  TICKET_STATUSES,
  type TicketBands,
  ticketBandsProblem,
  type TicketMeasure,
  type TicketReportRow,
  type TicketRowFilter,
  type TicketStatus,
  type TicketType,
} from '@tawsela/shared';
import { ArrowDown, ArrowUp, CheckCircle2, Eye, X } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { type Column, DataTable } from '@/components/DataTable';
import { Button, Dialog, ErrorLine, Pill, SelectField } from '@/components/ui';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { useCan } from '@/features/auth/permissions';
import { TicketActions } from '@/features/support/screens/ComplaintsPage';
import { useSaveTicketBands, useTicketReport } from '../api/reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';

const PAGE = 10;
const minutes = (n: number | null) => (n === null ? '—' : `${n} د`);
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { timeZone: 'Africa/Cairo', dateStyle: 'short', timeStyle: 'short' });
const TYPE_LABELS: Record<TicketType, string> = { complaint: 'شكوى', suggestion: 'اقتراح' };
const SIDE_ICONS: Record<BandSide, ReactNode> = {
  below: <ArrowDown className="size-4 text-tw-ink-2" aria-hidden />,
  within: <CheckCircle2 className="size-4 text-tw-ok" aria-hidden />,
  above: <ArrowUp className="size-4 text-tw-danger" aria-hidden />,
};
/** A ticket's minutes for a measure, or "قبل التتبع" for one closed before taking existed. */
const timed = (r: TicketReportRow, m: TicketMeasure) => (r.tracked ? minutes(r[m]) : 'قبل التتبع');

/**
 * التقارير › تقرير الشكاوى والاقتراحات (B2, item 13; laid out like the owner's reference): the bands of
 * minutes per measure, the overview, how many tickets fell below, within or above each band (a click
 * filters the table), and every ticket of the period with its handler and minutes, 10 a page.
 */
export function TicketReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const report = useTicketReport(period);
  const r = report.data;
  const [filter, setFilter] = useState<TicketRowFilter>({});
  const [viewing, setViewing] = useState<number | null>(null);

  const rows = r ? filterTicketRows(r.rows, r.bands, filter) : [];
  const handlers = r ? [...new Map(r.rows.flatMap((t) => (t.handler ? [[t.handler.id, t.handler.name] as const] : []))).entries()] : [];
  const change = setFilter;
  const open = r?.rows.find((t) => t.id === viewing) ?? null;

  const columns: Column<TicketReportRow>[] = [
    { key: 'id', label: 'كود التذكرة', kind: 'number', value: (t) => t.id, render: (t) => <span dir="ltr">#{t.id}</span> },
    { key: 'order', label: 'كود الطلب', value: (t) => t.order?.code ?? null, render: (t) => (t.order ? <span dir="ltr">#{t.order.code}</span> : '—') },
    {
      key: 'text',
      label: 'السبب',
      wrap: true,
      value: (t) => t.text,
      render: (t) => (
        <span className="line-clamp-2">
          <span className="font-semibold">{TYPE_LABELS[t.type]}: </span>
          {t.text}
        </span>
      ),
    },
    { key: 'created', label: 'زمن التذكرة', value: (t) => t.createdAt, render: (t) => <span dir="ltr">{when(t.createdAt)}</span> },
    {
      key: 'status',
      label: 'الحالة',
      value: (t) => TICKET_STATUS_LABELS[t.status],
      render: (t) => <Pill tone={t.status === 'done' ? 'ok' : t.status === 'taken' ? 'muted' : 'danger'}>{TICKET_STATUS_LABELS[t.status]}</Pill>,
    },
    { key: 'handler', label: 'المستلم', value: (t) => t.handler?.name ?? null },
    { key: 'from', label: 'المستخدم', value: (t) => t.from.name, render: (t) => `${t.from.name}${t.from.role === 'driver' ? ' (مندوب)' : ''}` },
    { key: 'accept', label: 'وقت القبول', kind: 'number', value: (t) => (t.tracked ? t.accept : null), render: (t) => timed(t, 'accept') },
    { key: 'resolve', label: 'وقت الحل', kind: 'number', value: (t) => (t.tracked ? t.resolve : null), render: (t) => timed(t, 'resolve') },
    { key: 'total', label: 'إجمالي الوقت', kind: 'number', value: (t) => (t.tracked ? t.total : null), render: (t) => timed(t, 'total') },
    {
      key: 'view',
      label: '',
      render: (t) => (
        <button type="button" aria-label={`عرض التذكرة: ${t.text}`} onClick={() => setViewing(t.id)} className="grid size-9 place-items-center rounded-full bg-tw-50 text-tw-700 hover:bg-tw-100">
          <Eye className="size-4" aria-hidden />
        </button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">تقرير الشكاوى والاقتراحات</h1>
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            {/* Saved bands (here or by another admin) start the form again. */}
            <BandsEditor key={JSON.stringify(r.bands)} bands={r.bands} />

            <Card title="نظرة عامة">
              <KpiCards
                items={[
                  { label: 'إجمالي التذاكر', value: r.overview.count, kind: 'number' },
                  { label: 'تذاكر جديدة', value: r.overview.open, kind: 'number' },
                  { label: 'تذاكر قيد المعالجة', value: r.overview.taken, kind: 'number' },
                  { label: 'تذاكر مغلقة', value: r.overview.done, kind: 'number' },
                  { label: 'متوسط وقت القبول', value: minutes(r.overview.accept), kind: 'text' },
                  { label: 'متوسط وقت الحل من القبول', value: minutes(r.overview.resolve), kind: 'text' },
                  { label: 'متوسط إجمالي الوقت', value: minutes(r.overview.total), kind: 'text' },
                ]}
              />
              <p className="text-xs text-tw-ink-2">التذاكر اللي اتقفلت قبل ما الاستلام يبدأ مكتوب عليها «قبل التتبع»، ومش داخلة في المتوسطات والنسب.</p>
            </Card>

            <Card title="الالتزام بالنطاقات" note="اضغط على أي قسم لفلترة الجدول">
              <div className="grid gap-4 lg:grid-cols-2">
                {TICKET_MEASURES.map((m) => (
                  <div key={m} className="flex flex-col gap-3 rounded-2xl border border-tw-line p-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold">{TICKET_MEASURE_LABELS[m]}</h3>
                      <span className="rounded-full bg-tw-input px-2 py-0.5 text-xs text-tw-ink-2" dir="ltr">
                        {r.bands[m].min} - {r.bands[m].max} د
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {BAND_SIDES.map((side) => {
                        const share = r.compliance[m][side];
                        const on = filter.band?.measure === m && filter.band.side === side;
                        return (
                          <button
                            key={side}
                            type="button"
                            aria-pressed={on}
                            aria-label={`${TICKET_MEASURE_LABELS[m]}: ${BAND_SIDE_LABELS[side]}، ${share.count} تذكرة`}
                            onClick={() => change({ ...filter, band: on ? undefined : { measure: m, side } })}
                            className={`flex flex-col items-center gap-0.5 rounded-xl p-3 text-center ${on ? 'bg-tw-50 ring-2 ring-tw' : 'hover:bg-tw-surface'}`}
                          >
                            {SIDE_ICONS[side]}
                            <span className="text-xl font-bold">{share.count}</span>
                            <span className="text-xs text-tw-ink-2">{share.percent}%</span>
                            <span className="text-xs text-tw-ink-2">{BAND_SIDE_LABELS[side]}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title="تفاصيل التذاكر">
              <div className="flex flex-wrap items-end gap-3">
                <SelectField<'' | TicketStatus>
                  label="الحالة"
                  value={filter.status ?? ''}
                  options={[{ value: '', label: 'الكل' }, ...TICKET_STATUSES.map((s) => ({ value: s, label: TICKET_STATUS_LABELS[s] }))]}
                  onChange={(v) => change({ ...filter, status: v || undefined })}
                />
                <SelectField<'' | TicketType>
                  label="النوع"
                  value={filter.type ?? ''}
                  options={[
                    { value: '', label: 'الكل' },
                    { value: 'complaint', label: 'شكوى' },
                    { value: 'suggestion', label: 'اقتراح' },
                  ]}
                  onChange={(v) => change({ ...filter, type: v || undefined })}
                />
                <SelectField<string>
                  label="المستلم"
                  value={filter.handler === undefined ? '' : String(filter.handler)}
                  options={[{ value: '', label: 'الكل' }, ...handlers.map(([id, name]) => ({ value: String(id), label: name }))]}
                  onChange={(v) => change({ ...filter, handler: v ? Number(v) : undefined })}
                />
                {filter.band ? (
                  <button
                    type="button"
                    onClick={() => change({ ...filter, band: undefined })}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-tw-50 px-4 text-sm font-semibold text-tw-700"
                  >
                    {`${TICKET_MEASURE_LABELS[filter.band.measure]}: ${BAND_SIDE_LABELS[filter.band.side]}`}
                    <X className="size-4" aria-label="إلغاء الفلتر" />
                  </button>
                ) : null}
                <span className="ms-auto text-sm text-tw-ink-2">{rows.length} تذكرة</span>
              </div>
              {rows.length ? (
                // A new filter starts again on the first page.
                <DataTable key={JSON.stringify(filter)} label="تفاصيل التذاكر" columns={columns} rows={rows} rowKey={(t) => t.id} pageSize={PAGE} />
              ) : (
                <p className="py-8 text-center text-sm text-tw-ink-2">مفيش تذاكر بالفلتر ده</p>
              )}
            </Card>
          </>
        ) : null}
      </ReportBody>
      {open ? <TicketViewer ticket={open} onClose={() => setViewing(null)} /> : null}
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-4 rounded-2xl border border-tw-line bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{title}</h2>
        {note ? <p className="text-xs text-tw-ink-2">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** ضبط نطاقات الأداء: من / إلى per measure, drawn on its scale; saved with reports.tickets.bands. */
function BandsEditor({ bands }: { bands: TicketBands }) {
  const can = useCan();
  const editable = can('reports.tickets.bands');
  const save = useSaveTicketBands();
  const [draft, setDraft] = useState<Record<TicketMeasure, { min: string; max: string }>>(() => asDraft(bands));
  const saved = JSON.stringify(asDraft(bands));

  const parsed = Object.fromEntries(TICKET_MEASURES.map((m) => [m, { min: Number(draft[m].min), max: Number(draft[m].max) }])) as TicketBands;
  const valid = TICKET_MEASURES.every((m) => draft[m].min.trim() !== '' && draft[m].max.trim() !== '') && ticketBandsProblem(parsed) === null;
  const changed = JSON.stringify(draft) !== saved;
  const set = (m: TicketMeasure, end: 'min' | 'max', value: string) => setDraft({ ...draft, [m]: { ...draft[m], [end]: value } });

  return (
    <Card title="ضبط نطاقات الأداء (دقائق)">
      <div className="grid gap-4 md:grid-cols-3">
        {TICKET_MEASURES.map((m) => {
          const scale = TICKET_BAND_SCALE[m];
          const from = Math.min(Math.max(0, parsed[m].min || 0), scale);
          const to = Math.min(Math.max(from, parsed[m].max || 0), scale);
          return (
            <div key={m} className="flex flex-col gap-3 rounded-2xl border border-tw-line p-4">
              <h3 className="font-bold">{TICKET_MEASURE_LABELS[m]}</h3>
              <div className="relative h-2 rounded-full bg-tw-input" aria-hidden>
                <div className="absolute inset-y-0 rounded-full bg-tw" style={{ insetInlineStart: `${(from / scale) * 100}%`, width: `${((to - from) / scale) * 100}%` }} />
              </div>
              <div className="flex justify-between text-xs text-tw-ink-2" aria-hidden>
                <span>0 د</span>
                <span>{scale} د</span>
              </div>
              <div className="flex items-center gap-2">
                {(['min', 'max'] as const).map((end) => (
                  <label key={end} className="flex flex-1 flex-col gap-1 text-xs text-tw-ink-2">
                    {end === 'min' ? 'من' : 'إلى'}
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={scale}
                      aria-label={`${TICKET_MEASURE_LABELS[m]}: ${end === 'min' ? 'من' : 'إلى'}`}
                      value={draft[m][end]}
                      disabled={!editable}
                      onChange={(e) => set(m, end, e.target.value)}
                      className="h-11 rounded-xl bg-tw-input px-3 text-center text-base font-semibold text-tw-ink outline-none focus:ring-2 focus:ring-tw/40 disabled:opacity-60"
                    />
                  </label>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {editable ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!changed || !valid} loading={save.isPending} onClick={() => save.mutate(parsed)}>
            حفظ النطاقات
          </Button>
          {changed && !valid ? <ErrorLine>أرقام صحيحة: البداية أقل من النهاية، وفي حدود المقياس.</ErrorLine> : null}
          {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
        </div>
      ) : null}
    </Card>
  );
}

const asDraft = (bands: TicketBands) =>
  Object.fromEntries(TICKET_MEASURES.map((m) => [m, { min: String(bands[m].min), max: String(bands[m].max) }])) as Record<TicketMeasure, { min: string; max: string }>;

/** The ticket in full: what was sent, by whom, who took it, its minutes, and its actions. */
function TicketViewer({ ticket: t, onClose }: { ticket: TicketReportRow; onClose: () => void }) {
  return (
    <Dialog title={`تذكرة رقم #${t.id}`} onClose={onClose} wide>
      <div className="flex flex-col gap-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-tw-ink-2">النوع</dt>
          <dd className="font-semibold">{TYPE_LABELS[t.type]}</dd>
          <dt className="text-tw-ink-2">الحالة</dt>
          <dd className="font-semibold">{TICKET_STATUS_LABELS[t.status]}</dd>
          <dt className="text-tw-ink-2">المستخدم</dt>
          <dd className="font-semibold">
            {t.from.name}
            {t.from.role === 'driver' ? ' (مندوب)' : ''}{' '}
            <a href={`tel:${t.from.phone}`} dir="ltr" className="font-normal text-tw-ink-2 hover:text-tw">
              {t.from.phone}
            </a>
          </dd>
          <dt className="text-tw-ink-2">المستلم</dt>
          <dd className="font-semibold">{t.handler?.name ?? '—'}</dd>
          {t.order ? (
            <>
              <dt className="text-tw-ink-2">الطلب</dt>
              <dd className="font-semibold">
                <span dir="ltr">#{t.order.code}</span> · {t.order.store}
              </dd>
            </>
          ) : null}
          <dt className="text-tw-ink-2">زمن التذكرة</dt>
          <dd dir="ltr" className="text-end">
            {when(t.createdAt)}
          </dd>
          {TICKET_MEASURES.map((m) => (
            <div key={m} className="contents">
              <dt className="text-tw-ink-2">{TICKET_MEASURE_LABELS[m]}</dt>
              <dd className="font-semibold">{timed(t, m)}</dd>
            </div>
          ))}
        </dl>
        <p className="rounded-xl bg-tw-surface p-3 text-sm whitespace-pre-wrap">{t.text}</p>
        {t.items.length ? (
          <div className="flex flex-wrap gap-1">
            {t.items.map((item) => (
              <Pill key={item} tone="danger">
                {item}
              </Pill>
            ))}
          </div>
        ) : null}
        {t.photos.length ? (
          <div className="flex flex-wrap gap-2">
            {t.photos.map((photo, i) => (
              <a key={photo} href={mediaUrl(photo)} target="_blank" rel="noreferrer" aria-label={`صورة ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(photo)} alt="" className="size-24 rounded-lg bg-tw-input object-cover" />
              </a>
            ))}
          </div>
        ) : null}
        <TicketActions ticket={t} />
      </div>
    </Dialog>
  );
}
