'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { APP_PLATFORMS, type AppPlatform, appVersionProblem, type PlatformVersion, type VersionPolicy } from '@tawsela/shared';
import { useRef, useState } from 'react';
import { api } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine, LoadState, TextField } from '@/components/ui';

const KEY = ['admin', 'settings', 'app-version'] as const;
const NAMES: Record<AppPlatform, string> = { android: 'أندرويد', ios: 'آيفون' };

type Draft = Record<AppPlatform, { minBuild: string; latestBuild: string; storeUrl: string }>;

const toDraft = (p: VersionPolicy): Draft =>
  Object.fromEntries(APP_PLATFORMS.map((k) => [k, { minBuild: String(p[k].minBuild), latestBuild: String(p[k].latestBuild), storeUrl: p[k].storeUrl }])) as Draft;

/** A whole build number from 1, or null. */
const whole = (v: string) => (/^\d{1,10}$/.test(v.trim()) && Number(v) >= 1 ? Number(v) : null);

function fromDraft(d: Draft['android']): PlatformVersion | null {
  const minBuild = whole(d.minBuild);
  const latestBuild = whole(d.latestBuild);
  return minBuild === null || latestBuild === null ? null : { minBuild, latestBuild, storeUrl: d.storeUrl.trim() };
}

const PROBLEM = { order: 'آخر إصدار لا يكون أقل من أقل إصدار مسموح', link: 'أضف رابط التحديث (https://…) قبل طلب التحديث' } as const;

/**
 * الإعدادات › إصدار التطبيق (L13) [Open: name and layout ours]: per platform, the lowest build that still
 * works (older ones see "حدّث التطبيق" and cannot go on), the latest build (older ones are asked once)
 * and the update link. The build is Android's versionCode / iOS's buildNumber, shown in each release.
 */
export function AppVersionPage() {
  const policy = useQuery({ queryKey: KEY, queryFn: () => api.request<VersionPolicy>('/admin/settings/app-version') });
  if (policy.isPending || policy.isError) {
    return <LoadState error={policy.isError ? errorMessage(policy.error) : undefined} onRetry={() => void policy.refetch()} />;
  }
  return <VersionForm initial={policy.data} />;
}

function VersionForm({ initial }: { initial: VersionPolicy }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (body: VersionPolicy) => api.request<VersionPolicy>('/admin/settings/app-version', { method: 'PUT', body }),
    onSuccess: (saved) => client.setQueryData(KEY, saved),
  });
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const set = (p: AppPlatform, field: keyof Draft['android'], value: string) => {
    edits.current++;
    setSaved(false);
    setDraft((d) => ({ ...d, [p]: { ...d[p], [field]: value } }));
  };

  const parsed = Object.fromEntries(APP_PLATFORMS.map((p) => [p, fromDraft(draft[p])])) as Record<AppPlatform, PlatformVersion | null>;
  const problems = Object.fromEntries(APP_PLATFORMS.map((p) => [p, parsed[p] ? appVersionProblem(parsed[p]!) : null])) as Record<AppPlatform, 'order' | 'link' | null>;
  const ready = APP_PLATFORMS.every((p) => parsed[p] && !problems[p]);

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">إصدار التطبيق</h1>
        <p className="text-sm text-tw-ink-2">
          الإصدار هو رقم البناء الظاهر مع كل نسخة. أي نسخة أقل من «أقل إصدار مسموح» تتوقف وتطلب التحديث، وأي نسخة أقل من «آخر إصدار» تقترح التحديث مرة واحدة.
        </p>
      </div>
      {APP_PLATFORMS.map((p) => (
        <section key={p} aria-label={NAMES[p]} className="flex flex-col gap-4 rounded-xl border border-tw-line p-5">
          <h2 className="text-lg font-bold">{NAMES[p]}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="أقل إصدار مسموح" inputMode="numeric" dir="ltr" value={draft[p].minBuild} onChange={(e) => set(p, 'minBuild', e.target.value)} />
            <TextField label="آخر إصدار" inputMode="numeric" dir="ltr" value={draft[p].latestBuild} onChange={(e) => set(p, 'latestBuild', e.target.value)} />
          </div>
          <TextField label="رابط التحديث" dir="ltr" placeholder="https://play.google.com/store/apps/details?id=…" value={draft[p].storeUrl} onChange={(e) => set(p, 'storeUrl', e.target.value)} />
          {problems[p] ? <ErrorLine>{PROBLEM[problems[p]!]}</ErrorLine> : null}
        </section>
      ))}
      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-4">
        <Button
          disabled={!ready}
          loading={save.isPending}
          className="min-w-40"
          onClick={() => {
            const sent = edits.current;
            save.mutate({ android: parsed.android!, ios: parsed.ios! }, { onSuccess: () => setSaved(edits.current === sent) });
          }}
        >
          حفظ
        </Button>
        {saved ? (
          <p role="status" className="text-sm font-semibold text-tw-ok">
            تم حفظ التغييرات
          </p>
        ) : null}
      </div>
    </div>
  );
}
