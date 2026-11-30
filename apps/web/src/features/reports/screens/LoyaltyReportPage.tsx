'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, LOYALTY_RULES, LOYALTY_SEGMENT_LABELS, LOYALTY_SEGMENTS, type LoyaltyRow, type LoyaltySegment, presetPeriod, type ReportPeriod } from '@tawsela/shared';
import { useMemo, useState } from 'react';
import { SelectField } from '@/components/ui';
import { useStores } from '@/features/catalog/api/catalog';
import { SendButton } from '@/features/outreach/components/SendWindow';
import { useLoyaltyReport } from '../api/reports';
import { customerColumns } from '../components/customer-columns';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Section } from '../components/ReportSection';
import type { ReportColumn } from '../components/ReportTable';

const COLUMNS: ReportColumn<LoyaltyRow>[] = [
  ...customerColumns<LoyaltyRow>(),
  { key: 'segments', label: 'الشريحة', value: (c) => c.segments.map((s) => LOYALTY_SEGMENT_LABELS[s]).join('، ') },
  { key: 'firstOrder', label: 'أول طلب', value: (c) => c.firstOrder },
  { key: 'lastOrder', label: 'آخر طلب', value: (c) => c.lastOrder },
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
  { key: 'delivered', label: 'اتسلمت', kind: 'number', value: (c) => c.delivered },
  { key: 'cancelled', label: 'اتلغت', kind: 'number', value: (c) => c.cancelled },
  { key: 'spent', label: 'المشتريات', kind: 'money', value: (c) => c.spent },
  { key: 'rating', label: 'التقييم', kind: 'number', value: (c) => c.rating },
  { key: 'ratings', label: 'عدد التقييمات', kind: 'number', value: (c) => c.ratings },
  { key: 'complaints', label: 'الشكاوى', kind: 'number', value: (c) => c.complaints },
];

/**
 * التقارير › العملاء الأوفياء لكل مورد (D15): pick a supplier and a period; its customers in the
 * segments of the fixed rules shown on the page, with their rating and complaints, the send window
 * and Excel.
 */
export function LoyaltyReportPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const [storeId, setStoreId] = useState('');
  const [segment, setSegment] = useState<LoyaltySegment | 'all'>('all');
  const [picked, setPicked] = useState<(string | number)[]>([]);
  const stores = useStores();
  const report = useLoyaltyReport(storeId ? Number(storeId) : null, period);
  const r = storeId ? report.data : undefined;
  const rows = useMemo(() => (r ? (segment === 'all' ? r.rows : r.rows.filter((c) => c.segments.includes(segment))) : []), [r, segment]);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">العملاء الأوفياء لكل مورد</h1>
      <div className="flex flex-wrap items-end gap-4">
        <SelectField
          label="المورد"
          value={storeId}
          options={[{ value: '', label: 'اختار مورد' }, ...(stores.data ?? []).map((s) => ({ value: String(s.id), label: s.name }))]}
          onChange={(v) => {
            setStoreId(v);
            setPicked([]);
          }}
        />
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
        <SelectField
          label="الشريحة"
          value={segment}
          options={[{ value: 'all' as const, label: 'كل الشرائح' }, ...LOYALTY_SEGMENTS.map((s) => ({ value: s, label: LOYALTY_SEGMENT_LABELS[s] }))]}
          onChange={setSegment}
        />
      </div>
      <section aria-labelledby="loyalty-rules" className="rounded-2xl border border-tw-line bg-white p-4">
        <h2 id="loyalty-rules" className="mb-2 font-bold">
          قواعد الشرائح
        </h2>
        <ul className="list-disc ps-5 text-sm leading-7">
          {LOYALTY_SEGMENTS.map((s) => (
            <li key={s}>{LOYALTY_RULES[s]}</li>
          ))}
        </ul>
        <p className="text-xs text-tw-ink-2">آخر 30 و60 يوم بيخلصوا في آخر يوم في الفترة. العميل ممكن يبقى في أكتر من شريحة.</p>
      </section>
      {!storeId ? (
        <p className="text-sm text-tw-ink-2">اختار مورد علشان تشوف عملاءه.</p>
      ) : (
        <ReportBody query={report}>
          {r ? (
            <>
              <KpiCards items={[{ label: 'العملاء', value: r.rows.length }, ...LOYALTY_SEGMENTS.map((s) => ({ label: LOYALTY_SEGMENT_LABELS[s], value: r.counts[s] }))]} />
              <Section
                id="loyal-customers"
                title={`عملاء ${r.store.name}`}
                period={period}
                columns={COLUMNS}
                rows={rows}
                rowKey={(c) => c.id}
                selected={picked}
                onSelectedChange={setPicked}
                actions={<SendButton all={rows.map((c) => c.id)} picked={picked} />}
              />
            </>
          ) : null}
        </ReportBody>
      )}
    </div>
  );
}
