'use client';

import { cairoDay, formatMoney, POINTS_REASON_LABELS, type PointsHistory, type RedeemableReport, WALLET_KIND_LABELS } from '@tawsela/shared';
import { FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { IconButton, LoadState } from '@/components/ui';
import { SendButton } from '@/features/outreach/components/SendWindow';
import { customerColumns } from '@/features/reports/components/customer-columns';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { Section } from '@/features/reports/components/ReportSection';
import { cairoDateTime, type ReportColumn } from '@/features/reports/components/ReportTable';
import { buildWorkbook, saveFile } from '@/features/reports/excel';
import { fetchPointsHistory, useRedeemable } from '../api/money';

type Row = RedeemableReport['rows'][number];
type Entry = PointsHistory['entries'][number];

const HISTORY_COLUMNS: ReportColumn<Entry>[] = [
  { key: 'at', label: 'الوقت', value: (e) => cairoDateTime(e.at) },
  { key: 'kind', label: 'النوع', value: (e) => WALLET_KIND_LABELS[e.kind] },
  { key: 'reason', label: 'السبب', value: (e) => POINTS_REASON_LABELS[e.reason] },
  { key: 'points', label: 'النقاط', kind: 'number', value: (e) => e.points },
  { key: 'note', label: 'الملاحظة', value: (e) => e.note },
  { key: 'order', label: 'الطلب', value: (e) => e.orderCode },
  { key: 'by', label: 'بواسطة', value: (e) => e.by ?? 'التطبيق' },
];

/** One customer's whole points history as an .xlsx, asked for when clicked. */
function HistoryExport({ row }: { row: Row }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const history = await fetchPointsHistory(row.id);
      const title = `سجل نقاط ${row.name}`;
      saveFile(await buildWorkbook({ sheet: title, columns: HISTORY_COLUMNS, rows: history.entries }), `${title} ${cairoDay(new Date())}.xlsx`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="inline-flex items-center gap-1">
      <IconButton label={`سجل نقاط ${row.name}`} disabled={busy} onClick={() => void run()}>
        <FileSpreadsheet className="size-4" aria-hidden />
      </IconButton>
      {failed ? <span className="text-xs text-tw-danger">تعذر التصدير</span> : null}
    </span>
  );
}

const EXPORT_COLUMNS: ReportColumn<Row>[] = [
  ...customerColumns<Row>(),
  { key: 'balance', label: 'النقاط', kind: 'number', value: (r) => r.balance },
  { key: 'worth', label: 'قيمتها', kind: 'money', value: (r) => r.worth },
];
const COLUMNS: ReportColumn<Row>[] = [...EXPORT_COLUMNS, { key: 'history', label: 'سجل النقاط', value: () => null, render: (r) => <HistoryExport row={r} /> }];

/**
 * العملاء › نقاط العملاء (D17): the customers who can spend their points now (a balance at or over the
 * minimum), each balance in cash; Excel for the whole list and, per customer, their whole history.
 */
export function PointsPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [picked, setPicked] = useState<(string | number)[]>([]);
  const report = useRedeemable();
  if (report.isPending || report.isError) return <LoadState error={report.isError ? errorMessage(report.error) : undefined} onRetry={() => void report.refetch()} />;
  const r = report.data;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">نقاط العملاء</h1>
      <KpiCards
        items={[
          { label: 'يقدروا يستبدلوا', value: r.rows.length },
          { label: 'نقاطهم', value: r.rows.reduce((n, c) => n + c.balance, 0) },
          { label: 'قيمة نقاطهم', value: r.rows.reduce((n, c) => n + c.worth, 0), kind: 'money' },
        ]}
      />
      <p className="text-sm text-tw-ink-2">
        الحد الأدنى للاستبدال {r.settings.minimum} نقطة، والنقطة بـ {formatMoney(r.settings.pointValue)}.
      </p>
      <Section
        id="redeemable"
        title="يقدروا يستبدلوا دلوقتي"
        period={{ from: today, to: today }}
        columns={COLUMNS}
        exportColumns={EXPORT_COLUMNS}
        rows={r.rows}
        rowKey={(c) => c.id}
        selected={picked}
        onSelectedChange={setPicked}
        actions={<SendButton all={r.rows.map((c) => c.id)} picked={picked} />}
      />
    </div>
  );
}
