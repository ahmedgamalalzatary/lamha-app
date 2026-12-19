'use client';

import { type AdminBotSettings, BOT_DAILY_LIMIT_RANGE, type BotSettings, botSettingsProblem } from '@tawsela/shared';
import { useRef, useState } from 'react';
import { Button, ErrorLine, LoadState, Switch, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useCan } from '@/features/auth/permissions';
import { useBotSettings, useSaveBotSettings } from '../api/bot';

/** الإعدادات › مساعد وصّل (E2): the switch, each customer's questions a day, and today's use. */
export function BotSettingsPage() {
  const settings = useBotSettings();
  if (settings.isPending || settings.isError) {
    return <LoadState error={settings.isError ? errorMessage(settings.error) : undefined} onRetry={() => void settings.refetch()} />;
  }
  return <SettingsForm current={settings.data} />;
}

function SettingsForm({ current }: { current: AdminBotSettings }) {
  const can = useCan();
  const editable = can('bot.settings');
  const save = useSaveBotSettings();
  // Null until the admin changes it: an untouched field follows the minute's refresh (another admin's
  // change), and only changed fields are sent.
  const [enabledDraft, setEnabled] = useState<boolean | null>(null);
  const [limitDraft, setLimit] = useState<string | null>(null);
  const enabled = enabledDraft ?? current.enabled;
  const limit = limitDraft ?? String(current.dailyLimit);
  const [saved, setSaved] = useState(false);
  const edits = useRef(0);
  const touch = () => {
    edits.current++;
    setSaved(false);
  };
  const change: Partial<BotSettings> = {
    ...(enabledDraft !== null && enabledDraft !== current.enabled ? { enabled: enabledDraft } : {}),
    ...(limitDraft !== null && Number(limitDraft) !== current.dailyLimit ? { dailyLimit: Number(limitDraft) } : {}),
  };
  const ready = editable && limit !== '' && Object.keys(change).length > 0 && botSettingsProblem(change) === null;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">مساعد وصّل</h1>
        <p className="text-sm text-tw-ink-2">
          شات ذكاء اصطناعي في الصفحة الرئيسية للتطبيق: يرشّح للعميل متاجر وأكل وعروض، ويقوله طلبه فين. ما بيضيفش للسلة وما بيطلبش، والمحادثة ما بتتحفظش.
        </p>
      </div>

      {!current.ready ? (
        <ErrorLine>إعدادات الذكاء الاصطناعي مش موجودة على السيرفر، فالمساعد مقفول عند العملاء حتى لو مفعّل هنا.</ErrorLine>
      ) : null}

      <section className="flex flex-col gap-3 rounded-2xl border border-tw-line p-5">
        <h2 className="text-lg font-bold">النهارده</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Stat label="أسئلة اتجاوبت" value={current.today.questions} />
          <Stat label="عملاء سألوا" value={current.today.customers} />
        </div>
        <p className="text-xs text-tw-ink-2">بتوقيت القاهرة. السؤال اللي المساعد فشل يجاوبه ما بيتحسبش.</p>
      </section>

      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
        <h2 className="text-lg font-bold">الإعدادات</h2>
        <Switch
          label="المساعد شغّال للعملاء"
          checked={enabled}
          disabled={!editable}
          onChange={(on) => {
            touch();
            setEnabled(on);
          }}
        />
        <div className="max-w-xs">
          <TextField
            label="أقصى عدد أسئلة للعميل في اليوم"
            type="number"
            min={BOT_DAILY_LIMIT_RANGE.min}
            max={BOT_DAILY_LIMIT_RANGE.max}
            step={1}
            disabled={!editable}
            value={limit}
            onChange={(e) => {
              touch();
              setLimit(e.target.value);
            }}
          />
        </div>
        <p className="text-xs text-tw-ink-2">
          من {BOT_DAILY_LIMIT_RANGE.min} إلى {BOT_DAILY_LIMIT_RANGE.max}. التغيير بيتطبق من السؤال الجاي، وكل سؤال بيتكلف فلوس عند مزوّد الذكاء الاصطناعي.
        </p>
      </section>

      {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      {editable ? (
        <div className="flex items-center gap-4">
          <Button
            disabled={!ready}
            loading={save.isPending}
            className="min-w-40"
            onClick={() => {
              const sent = edits.current;
              save.mutate(change, {
                onSuccess: () => {
                  if (edits.current !== sent) return;
                  setSaved(true);
                  setEnabled(null);
                  setLimit(null);
                },
              });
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
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-tw-surface p-4">
      <p className="text-sm text-tw-ink-2">{label}</p>
      <p className="text-2xl font-bold">{value}</p>
    </div>
  );
}
