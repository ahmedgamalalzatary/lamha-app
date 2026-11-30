'use client';

import {
  ACTIVITY_ACTION_LABELS,
  ACTIVITY_FILTERS,
  ACTIVITY_RULES,
  type ActivityFilter,
  type ActivityRow,
  activityShown,
  type ActiveAfterWeekReport,
  ACTIVE_FROM_DAY,
  formatMoney,
  cairoDay,
  CUSTOMER_REPORT_TABS,
  type CustomerPurchases,
  type CustomerReportTab,
  DEFAULT_REPORT_PRESET,
  defaultInactiveSince,
  type InactiveReport,
  type NeverOrderedReport,
  orderStatusLabel,
  presetPeriod,
  type ReportCustomer,
  type ReportPeriod,
  type TopCustomersReport,
} from '@tawsela/shared';
import { Bell, BellOff } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Button, Dialog, SelectField, TextField } from '@/components/ui';
import { useCustomers } from '@/features/customers/api/customers';
import { SendButton, SendWindow } from '@/features/outreach/components/SendWindow';
import { useActiveAfterWeek, useCustomerActivity, useCustomerPurchases, useInactiveCustomers, useNeverOrdered, useTopCustomers } from '../api/customer-reports';
import { KpiCards } from '../components/KpiCards';
import { PeriodPicker } from '../components/PeriodPicker';
import { ReportBody } from '../components/ReportBody';
import { Grid, Section } from '../components/ReportSection';
import { cairoDateTime, type ReportColumn } from '../components/ReportTable';

type Key = string | number;

/** The name (first: the selection box reads it), the 🔔 and the phone of every customer table. */
function customerColumns<T extends ReportCustomer>(): ReportColumn<T>[] {
  return [
    { key: 'name', label: 'الاسم', value: (c) => c.name },
    {
      key: 'bell',
      label: '🔔',
      value: (c) => (c.canNotify ? 'يوصله إشعارات' : 'لا يوصله إشعارات'),
      render: (c) =>
        c.canNotify ? (
          <Bell role="img" aria-label="يوصله إشعارات" className="size-4 text-tw-ok" />
        ) : (
          <BellOff role="img" aria-label="لا يوصله إشعارات" className="size-4 text-tw-ink-2" />
        ),
    },
    { key: 'phone', label: 'رقم الموبايل', value: (c) => c.phone },
    { key: 'state', label: 'الحساب', value: (c) => (c.disabled ? 'موقوف' : 'شغال') },
    { key: 'signedUp', label: 'تاريخ التسجيل', value: (c) => c.signedUp },
  ];
}

type InactiveRow = InactiveReport['rows'][number];
const INACTIVE_COLUMNS: ReportColumn<InactiveRow>[] = [
  ...customerColumns<InactiveRow>(),
  { key: 'orders', label: 'كل طلباته', kind: 'number', value: (c) => c.orders },
  { key: 'spent', label: 'مشترياته', kind: 'money', value: (c) => c.spent },
  { key: 'lastOrder', label: 'آخر طلب', value: (c) => c.lastOrder },
  { key: 'daysSince', label: 'أيام من آخر طلب', kind: 'number', value: (c) => c.daysSince },
];

type NeverRow = NeverOrderedReport['rows'][number];
const NEVER_COLUMNS: ReportColumn<NeverRow>[] = [...customerColumns<NeverRow>(), { key: 'lastOpened', label: 'آخر مرة فتح التطبيق', value: (c) => c.lastOpened }];

type TopRow = TopCustomersReport['rows'][number];
const TOP_COLUMNS: ReportColumn<TopRow>[] = [
  ...customerColumns<TopRow>(),
  { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
  { key: 'delivered', label: 'اتسلمت', kind: 'number', value: (c) => c.delivered },
  { key: 'cancelled', label: 'اتلغت', kind: 'number', value: (c) => c.cancelled },
  { key: 'spent', label: 'المشتريات', kind: 'money', value: (c) => c.spent },
  { key: 'average', label: 'متوسط الطلب', kind: 'money', value: (c) => c.average },
  { key: 'lastOrder', label: 'آخر طلب', value: (c) => c.lastOrder },
];

type ActiveRow = ActiveAfterWeekReport['rows'][number];
const ACTIVE_COLUMNS: ReportColumn<ActiveRow>[] = [
  ...customerColumns<ActiveRow>(),
  { key: 'firstActiveDay', label: `أول فتح من اليوم ${ACTIVE_FROM_DAY}`, value: (c) => c.firstActiveDay },
  { key: 'openDays', label: 'أيام فتح فيها', kind: 'number', value: (c) => c.openDays },
  { key: 'ordered', label: 'طلب؟', value: (c) => (c.orders ? 'طلب' : 'لسه') },
  { key: 'orders', label: 'طلباته', kind: 'number', value: (c) => c.orders },
];

type PurchaseOrder = CustomerPurchases['orders'][number];
const ORDER_COLUMNS: ReportColumn<PurchaseOrder>[] = [
  { key: 'code', label: 'رقم الطلب', value: (o) => o.code },
  { key: 'at', label: 'الوقت', value: (o) => cairoDateTime(o.at) },
  { key: 'store', label: 'المورد', value: (o) => o.store },
  { key: 'status', label: 'الحالة', value: (o) => orderStatusLabel(o.status) },
  { key: 'total', label: 'الإجمالي', kind: 'money', value: (o) => o.total },
];

type Item = CustomerPurchases['items'][number];
const ITEM_COLUMNS: ReportColumn<Item>[] = [
  { key: 'name', label: 'المنتج', value: (i) => i.name },
  { key: 'quantity', label: 'الكمية', kind: 'number', value: (i) => i.quantity },
  { key: 'spent', label: 'المبلغ', kind: 'money', value: (i) => i.spent },
];

/** The period of a tab, opening on the last 30 days. */
function usePeriod(today: string) {
  return useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
}

function Inactive({ today }: { today: string }) {
  const [since, setSince] = useState(() => defaultInactiveSince(today));
  const [picked, setPicked] = useState<Key[]>([]);
  const report = useInactiveCustomers(since);
  return (
    <>
      <TextField label="ما طلبوش من يوم" type="date" value={since} max={today} onChange={(e) => e.target.value && setSince(e.target.value)} className="max-w-xs" />
      <ReportBody query={report}>
        {report.data ? (
          <>
            <KpiCards items={[{ label: 'عملاء غير نشطين', value: report.data.rows.length, hint: `طلبوا قبل كده ومطلبوش من ${since}` }]} />
            <Section
              id="c-inactive"
              title="العملاء غير النشطين"
              period={{ from: since, to: today }}
              columns={INACTIVE_COLUMNS}
              rows={report.data.rows}
              rowKey={(c) => c.id}
              selected={picked}
              onSelectedChange={setPicked}
              actions={<SendButton all={report.data.rows.map((c) => c.id)} picked={picked} />}
            />
          </>
        ) : null}
      </ReportBody>
    </>
  );
}

function Never({ today }: { today: string }) {
  const [period, setPeriod] = usePeriod(today);
  const [picked, setPicked] = useState<Key[]>([]);
  const report = useNeverOrdered(period);
  const r = report.data;
  return (
    <>
      <PeriodPicker value={period} onChange={setPeriod} today={today} />
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'سجلوا في الفترة', value: r.signUps },
                { label: 'لم يطلبوا', value: r.rows.length, hint: 'ولا طلب لحد النهارده' },
              ]}
            />
            <Section
              id="c-never"
              title="العملاء اللي لم يطلبوا"
              period={period}
              columns={NEVER_COLUMNS}
              rows={r.rows}
              rowKey={(c) => c.id}
              selected={picked}
              onSelectedChange={setPicked}
              actions={<SendButton all={r.rows.map((c) => c.id)} picked={picked} />}
            />
          </>
        ) : null}
      </ReportBody>
    </>
  );
}

function Top({ today }: { today: string }) {
  const [period, setPeriod] = usePeriod(today);
  const [picked, setPicked] = useState<Key[]>([]);
  const report = useTopCustomers(period);
  return (
    <>
      <PeriodPicker value={period} onChange={setPeriod} today={today} />
      <ReportBody query={report}>
        {report.data ? (
          <Section
            id="c-top"
            title="الأكثر طلباً"
            period={period}
            columns={TOP_COLUMNS}
            rows={report.data.rows}
            rowKey={(c) => c.id}
            selected={picked}
            onSelectedChange={setPicked}
            actions={<SendButton all={report.data.rows.map((c) => c.id)} picked={picked} />}
          />
        ) : null}
      </ReportBody>
    </>
  );
}

function Active({ today }: { today: string }) {
  const [period, setPeriod] = usePeriod(today);
  const [picked, setPicked] = useState<Key[]>([]);
  const report = useActiveAfterWeek(period);
  const r = report.data;
  return (
    <>
      <PeriodPicker value={period} onChange={setPeriod} today={today} />
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'سجلوا في الفترة', value: r.signUps },
                { label: 'نشطين بعد أسبوع', value: r.active, hint: `فتحوا التطبيق من اليوم ${ACTIVE_FROM_DAY} بعد التسجيل` },
                { label: 'نسبة النشطين', value: `${r.signUps ? Math.round((r.active / r.signUps) * 1000) / 10 : 0}٪`, kind: 'text' },
                { label: 'منهم طلبوا', value: r.ordered },
              ]}
            />
            <p className="text-xs text-tw-ink-2">أيام فتح التطبيق بتتسجل من تحديث التطبيق الأخير بس؛ مفيش سجل قبل كده.</p>
            <Section
              id="c-active"
              title="النشطين بعد أسبوع"
              period={period}
              columns={ACTIVE_COLUMNS}
              rows={r.rows}
              rowKey={(c) => c.id}
              selected={picked}
              onSelectedChange={setPicked}
              actions={<SendButton all={r.rows.map((c) => c.id)} picked={picked} />}
            />
          </>
        ) : null}
      </ReportBody>
    </>
  );
}

const NOTIFY_LABEL = (c: ActivityRow) => (c.canNotify ? 'يوصله إشعارات' : 'لا يوصله إشعارات');

/** A customer's details in نشاط العملاء: the numbers, the suggested action and links to their orders. */
function ActivityDetails({ row, onSend, onClose }: { row: ActivityRow; onSend: () => void; onClose: () => void }) {
  const facts: [string, string | number][] = [
    ['رقم الموبايل', row.phone],
    ['🔔', NOTIFY_LABEL(row)],
    ['أيام فتح فيها', row.openDays],
    ['آخر فتح', row.lastOpened ?? '—'],
    ['الطلبات', row.orders],
    ['المشتريات', formatMoney(row.spent)],
  ];
  const link = 'font-semibold text-tw-700 hover:underline';
  return (
    <Dialog title={row.name} onClose={onClose}>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="flex flex-col">
            <dt className="text-tw-ink-2">{k}</dt>
            <dd className="font-semibold" dir="auto">
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <p className="rounded-xl bg-tw-50 p-3 text-sm font-semibold text-tw-700">الإجراء المقترح: {ACTIVITY_ACTION_LABELS[row.action]}</p>
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href={`/orders?status=delivered&customer=${row.id}`} className={link}>
          الطلبات المكتملة ({row.delivered})
        </Link>
        <Link href={`/orders?status=cancelled&customer=${row.id}`} className={link}>
          الطلبات الملغية ({row.cancelled})
        </Link>
      </div>
      <div className="flex items-center gap-3">
        <Button onClick={onSend} className="flex-1">
          إرسال إشعار
        </Button>
        <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
          إغلاق
        </button>
      </div>
    </Dialog>
  );
}

function Activity({ today }: { today: string }) {
  const [period, setPeriod] = usePeriod(today);
  const [picked, setPicked] = useState<Key[]>([]);
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [detail, setDetail] = useState<ActivityRow | null>(null);
  const [sendTo, setSendTo] = useState<number | null>(null);
  const report = useCustomerActivity(period);
  const r = report.data;
  const rows = useMemo(() => (r ? activityShown(r.rows, filter) : []), [r, filter]);
  const columns = useMemo<ReportColumn<ActivityRow>[]>(() => {
    const [name, ...rest] = customerColumns<ActivityRow>();
    return [
      {
        ...name!,
        render: (c) => (
          <button type="button" aria-label={`تفاصيل ${c.name}`} onClick={() => setDetail(c)} className="font-semibold text-tw-700 hover:underline">
            {c.name}
          </button>
        ),
      },
      ...rest,
      { key: 'openDays', label: 'أيام فتح فيها', kind: 'number', value: (c) => c.openDays },
      { key: 'lastOpened', label: 'آخر فتح', value: (c) => c.lastOpened },
      { key: 'orders', label: 'الطلبات', kind: 'number', value: (c) => c.orders },
      { key: 'delivered', label: 'اتسلمت', kind: 'number', value: (c) => c.delivered },
      { key: 'cancelled', label: 'اتلغت', kind: 'number', value: (c) => c.cancelled },
      { key: 'spent', label: 'المشتريات', kind: 'money', value: (c) => c.spent },
      { key: 'lastOrder', label: 'آخر طلب', value: (c) => c.lastOrder },
      { key: 'action', label: 'الإجراء المقترح', value: (c) => ACTIVITY_ACTION_LABELS[c.action] },
    ];
  }, []);
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
        <SelectField label="عرض" value={filter} options={ACTIVITY_FILTERS} onChange={setFilter} />
      </div>
      <ReportBody query={report}>
        {r ? (
          <>
            <KpiCards
              items={[
                { label: 'فتحوا التطبيق', value: r.kpis.opened },
                { label: 'طلبوا', value: r.kpis.ordered, hint: r.kpis.orderedUnseen ? `منهم ${r.kpis.orderedUnseen} من غير فتح متسجل` : undefined },
                { label: 'فتحوا ومطلبوش', value: r.kpis.browsed },
                { label: 'نسبة اللي طلبوا', value: `${r.kpis.conversion}٪`, kind: 'text', hint: 'من اللي فتحوا التطبيق' },
                { label: 'الطلبات', value: r.kpis.orders },
              ]}
            />
            <p className="text-xs text-tw-ink-2">أيام فتح التطبيق بتتسجل من تحديث التطبيق الأخير بس. اللي طلب في الفترة بيفضل مع اللي طلبوا حتى لو فتح التطبيق تاني بعدها.</p>
            <details className="text-xs text-tw-ink-2">
              <summary className="cursor-pointer">قواعد الإجراء المقترح</summary>
              <ul className="list-disc ps-5 leading-6">
                {ACTIVITY_RULES.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
            </details>
            <Section
              id="c-activity"
              title="نشاط العملاء"
              period={period}
              columns={columns}
              rows={rows}
              rowKey={(c) => c.id}
              selected={picked}
              onSelectedChange={setPicked}
              actions={<SendButton all={rows.map((c) => c.id)} picked={picked} />}
            />
          </>
        ) : null}
      </ReportBody>
      {detail ? (
        <ActivityDetails
          row={detail}
          onClose={() => setDetail(null)}
          onSend={() => {
            setSendTo(detail.id);
            setDetail(null);
          }}
        />
      ) : null}
      {sendTo !== null ? <SendWindow userIds={[sendTo]} onClose={() => setSendTo(null)} /> : null}
    </>
  );
}

function Purchases({ today }: { today: string }) {
  const [period, setPeriod] = usePeriod(today);
  const [q, setQ] = useState('');
  const [customerId, setCustomerId] = useState<number | null>(null);
  const found = useCustomers(q);
  const report = useCustomerPurchases(customerId, period);
  const r = customerId === null ? undefined : report.data;
  const searching = q.trim().length >= 2;

  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <TextField label="ابحث بالاسم أو رقم الموبايل" value={q} onChange={(e) => setQ(e.target.value)} className="w-full max-w-sm" />
        <PeriodPicker value={period} onChange={setPeriod} today={today} />
      </div>
      {searching && found.data ? (
        <ul aria-label="العملاء" className="flex flex-wrap gap-2">
          {found.data.slice(0, 10).map((c) => (
            <li key={c.id}>
              <button
                type="button"
                aria-label={`${c.name} ${c.phone}`}
                aria-pressed={customerId === c.id}
                onClick={() => setCustomerId(c.id)}
                className={`rounded-xl border px-3 py-2 text-sm ${customerId === c.id ? 'border-tw bg-tw-50 font-semibold text-tw' : 'border-tw-line bg-white hover:border-tw'}`}
              >
                {c.name} <span dir="ltr">{c.phone}</span>
              </button>
            </li>
          ))}
          {found.data.length === 0 ? <li className="text-sm text-tw-ink-2">مفيش عميل بالاسم أو الرقم ده.</li> : null}
        </ul>
      ) : null}
      {customerId === null ? (
        <p className="text-sm text-tw-ink-2">اختار عميل علشان تشوف طلباته واللي اشتراه.</p>
      ) : (
        <ReportBody query={report}>
          {r ? (
            <>
              <h2 className="text-lg font-bold">
                {r.customer.name} <span dir="ltr">{r.customer.phone}</span>
              </h2>
              <KpiCards
                items={[
                  { label: 'الطلبات', value: r.totals.orders },
                  { label: 'اتسلمت', value: r.totals.delivered },
                  { label: 'المشتريات', value: r.totals.spent, kind: 'money', hint: 'من الطلبات اللي اتسلمت' },
                ]}
              />
              <Grid>
                <Section id="c-orders" title="طلباته" period={period} columns={ORDER_COLUMNS} rows={r.orders} rowKey={(o) => o.id} />
                <Section id="c-items" title="اللي اشتراه" period={period} columns={ITEM_COLUMNS} rows={r.items} rowKey={(i) => i.name} />
              </Grid>
            </>
          ) : null}
        </ReportBody>
      )}
    </>
  );
}

/**
 * التقارير › تقارير العملاء (D11): five customer lists, one tab each. Every customer row shows the 🔔
 * and has the selection box; "إرسال إشعار" opens the send window (D13) for the picked rows, or the whole
 * table when none is picked; each table exports to Excel.
 */
export function CustomerReportsPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [tab, setTab] = useState<CustomerReportTab>('inactive');
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">تقارير العملاء</h1>
      <div role="tablist" className="flex flex-wrap gap-6 border-b border-tw-line">
        {CUSTOMER_REPORT_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${tab === t.key ? 'border-tw text-tw' : 'border-transparent text-tw-ink-2 hover:text-tw'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="flex flex-col gap-6">
        {tab === 'inactive' ? <Inactive today={today} /> : null}
        {tab === 'never' ? <Never today={today} /> : null}
        {tab === 'top' ? <Top today={today} /> : null}
        {tab === 'purchases' ? <Purchases today={today} /> : null}
        {tab === 'active' ? <Active today={today} /> : null}
        {tab === 'activity' ? <Activity today={today} /> : null}
      </div>
    </div>
  );
}
