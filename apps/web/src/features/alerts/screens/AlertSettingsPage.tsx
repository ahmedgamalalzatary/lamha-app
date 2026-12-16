'use client';

import { ALERT_MINUTES, type AlertSettings, alertSettingsProblem } from '@tawsela/shared';
import { useRef, useState } from 'react';
import { Button, ErrorLine, LoadState, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useAlertSettings, useSaveAlertSettings } from '../api/alerts';

/** الإعدادات › التنبيهات (A2, item 6.1): when an order rings the admin bell as a problem. */
export function AlertSettingsPage() {
  const settings = useAlertSettings();
  if (settings.isPending || settings.isError) {
    return <LoadState error={settings.isError ? errorMessage(settings.error) : undefined} onRetry={() => void settings.refetch()} />;
  }
  return <SettingsForm initial={settings.data} />;
}

function SettingsForm({ initial }: { initial: AlertSettings }) {
  const save = useSaveAlertSettings();
  const [draft, setDraft] = useState({ storeAcceptMinutes: String(initial.storeAcceptMinutes), driverWaitMinutes: String(initial.driverWaitMinutes) });
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const set = (k: keyof typeof draft, v: string) => {
    edits.current++;
    setSaved(false);
    setDraft((d) => ({ ...d, [k]: v }));
  };
  const values: AlertSettings = { storeAcceptMinutes: Number(draft.storeAcceptMinutes), driverWaitMinutes: Number(draft.driverWaitMinutes) };
  const ready = draft.storeAcceptMinutes !== '' && draft.driverWaitMinutes !== '' && alertSettingsProblem(values) === null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">التنبيهات</h1>
        <p className="text-sm text-tw-ink-2">
          جرس لوحة التحكم يرن لكل طلب جديد، ورسالة أو شكوى أو اقتراح جديد، وأي طلب ملغي أو مرفوض. وهنا تحدد متى يُعتبر الطلب متأخراً.
        </p>
      </div>
      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
        <h2 className="text-lg font-bold">مشاكل الطلبات</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="المورد لم يقبل الطلب بعد (دقيقة)"
            type="number"
            min={ALERT_MINUTES.min}
            max={ALERT_MINUTES.max}
            step={1}
            value={draft.storeAcceptMinutes}
            onChange={(e) => set('storeAcceptMinutes', e.target.value)}
          />
          <TextField
            label="لا يوجد مندوب بعد بدء التجهيز (دقيقة)"
            type="number"
            min={ALERT_MINUTES.min}
            max={ALERT_MINUTES.max}
            step={1}
            value={draft.driverWaitMinutes}
            onChange={(e) => set('driverWaitMinutes', e.target.value)}
          />
        </div>
        <p className="text-xs text-tw-ink-2">
          من {ALERT_MINUTES.min} إلى {ALERT_MINUTES.max} دقيقة. كل طلب يرن مرة واحدة فقط لكل مشكلة.
        </p>
      </section>
      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-4">
        <Button
          disabled={!ready}
          loading={save.isPending}
          className="min-w-40"
          onClick={() => {
            const sent = edits.current;
            save.mutate(values, { onSuccess: () => setSaved(edits.current === sent) });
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
