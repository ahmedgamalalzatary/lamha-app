'use client';

import { CRASH_REPORT_KEEP_DAYS, type CrashReport } from '@tawsela/shared';
import { Bug } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { Button, Dialog, EmptyState, ErrorLine, LoadState, Pill } from '@/components/ui';
import { useCrashReports } from '../api/crash-reports';

const CAIRO = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** "2026/11/30 02:08" in Cairo time, Latin digits (contract §7). */
function cairoTime(iso: string): string {
  const p = Object.fromEntries(CAIRO.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.year}/${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

/** "TECNO KJ5 · Android 14". */
function phoneOf(r: CrashReport): string {
  const d = r.device;
  const model = [d.brand, d.model].filter(Boolean).join(' ') || '—';
  const os = [d.osName, d.osVersion].filter(Boolean).join(' ');
  return os ? `${model} · ${os}` : model;
}

const GB = 1024 ** 3;

/** The phone's details as the report brought them; a field the phone did not give is left out. */
function deviceLines(r: CrashReport): [string, string][] {
  const d = r.device;
  const lines: [string, string | undefined][] = [
    ['الشركة', d.manufacturer],
    ['الماركة', d.brand],
    ['الموديل', d.model],
    ['كود الموديل', d.modelId],
    ['النظام', [d.osName, d.osVersion].filter(Boolean).join(' ') || undefined],
    ['مستوى Android', d.apiLevel?.toString()],
    ['الذاكرة', d.totalMemory === undefined ? undefined : `${(d.totalMemory / GB).toFixed(1)} GB`],
    ['جهاز حقيقي', d.isDevice === undefined ? undefined : d.isDevice ? 'نعم' : 'لا (محاكي)'],
    ['الشاشة', d.screenWidth && d.screenHeight ? `${d.screenWidth}×${d.screenHeight} @${d.pixelRatio ?? 1}x` : undefined],
    ['لغة الموبايل', d.locale],
    ['المنطقة الزمنية', d.timeZone],
  ];
  return lines.filter((l): l is [string, string] => !!l[1]);
}

function ReportDialog({ report: r, onClose }: { report: CrashReport; onClose: () => void }) {
  const facts: [string, string][] = [
    ['حصل', cairoTime(r.happenedAt)],
    ['وصل', cairoTime(r.receivedAt)],
    ['الحساب', r.user ? `${r.user.name || '—'} · ${r.user.phone}` : 'غير مسجل الدخول'],
    ['الشاشة', r.screen ?? '—'],
    ['النسخة', `${r.platform === 'android' ? 'Android' : 'iOS'} build ${r.build}${r.version ? ` (${r.version})` : ''}`],
  ];
  return (
    <Dialog title={`${r.name}: ${r.message}`} onClose={onClose}>
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {[...facts, ...deviceLines(r)].map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-tw-ink-2">{k}</dt>
              <dd dir="auto">{v}</dd>
            </div>
          ))}
        </dl>
        {r.stack ? (
          <section className="flex flex-col gap-1">
            <h3 className="font-semibold">مكان الخطأ في الكود</h3>
            <pre dir="ltr" className="overflow-x-auto rounded-lg bg-tw-surface p-3 text-xs whitespace-pre-wrap">
              {r.stack}
            </pre>
          </section>
        ) : null}
        {r.componentStack ? (
          <section className="flex flex-col gap-1">
            <h3 className="font-semibold">الشاشات المفتوحة وقتها</h3>
            <pre dir="ltr" className="overflow-x-auto rounded-lg bg-tw-surface p-3 text-xs whitespace-pre-wrap">
              {r.componentStack.trim()}
            </pre>
          </section>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * الإعدادات › تقارير الأعطال (owner 2026-11-30): what failed in the app, on which phone and build, and who
 * was signed in, newest first. The app sends one when its code fails and shows "إعادة ضبط التطبيق"
 * instead of closing. Kept 90 days. [Open] Not in Tawsilty's captures: the name and layout are ours.
 */
export function CrashReportsPage() {
  const reports = useCrashReports();
  const [open, setOpen] = useState<CrashReport | null>(null);
  const list = reports.data?.pages.flatMap((p) => p.reports) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">تقارير الأعطال</h1>
        <p className="text-sm text-tw-ink-2">الأعطال اللي حصلت في التطبيق: على أي موبايل وأي نسخة، ومين كان مسجل. بتتمسح بعد {CRASH_REPORT_KEEP_DAYS} يوم.</p>
      </div>
      {reports.isPending || (reports.isError && !list.length) ? (
        <LoadState error={reports.isError ? errorMessage(reports.error) : undefined} onRetry={() => void reports.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState icon={Bug} title="مفيش أعطال" message="التطبيق مبعتش أي تقرير عطل." />
      ) : (
        <>
          <DataTable
            label="تقارير الأعطال"
            rows={list}
            rowKey={(r) => r.id}
            columns={[
              { key: 'at', label: 'الوقت', value: (r) => r.happenedAt, render: (r) => <span dir="ltr">{cairoTime(r.happenedAt)}</span> },
              {
                key: 'user',
                label: 'الحساب',
                value: (r) => (r.user ? r.user.name || r.user.phone : null),
                render: (r) => (r.user ? r.user.name || r.user.phone : <span className="text-tw-ink-2">غير مسجل</span>),
              },
              { key: 'phone', label: 'الموبايل', value: (r) => phoneOf(r), render: (r) => <span dir="auto">{phoneOf(r)}</span> },
              { key: 'build', label: 'النسخة', value: (r) => r.build },
              {
                key: 'fatal',
                label: 'التطبيق',
                value: (r) => (r.fatal ? 'وقف التطبيق' : 'كمّل'),
                render: (r) => (r.fatal ? <Pill tone="danger">وقف التطبيق</Pill> : <Pill tone="muted">كمّل</Pill>),
              },
              {
                key: 'error',
                label: 'الخطأ',
                wrap: true,
                value: (r) => `${r.name}: ${r.message}`,
                render: (r) => (
                  <span dir="ltr" className="break-all">
                    {r.name}: {r.message}
                  </span>
                ),
              },
              {
                key: 'actions',
                label: 'العمليات',
                render: (r) => (
                  <Button tone="soft" className="h-9 px-4" onClick={() => setOpen(r)}>
                    التفاصيل
                  </Button>
                ),
              },
            ]}
          />
          {reports.isFetchNextPageError ? <ErrorLine>{errorMessage(reports.error)}</ErrorLine> : null}
          {reports.hasNextPage ? (
            <Button tone="soft" className="self-start" loading={reports.isFetchingNextPage} onClick={() => void reports.fetchNextPage()}>
              عرض المزيد
            </Button>
          ) : null}
        </>
      )}
      {open ? <ReportDialog report={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
