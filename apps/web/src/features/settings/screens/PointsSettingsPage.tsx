'use client';

import { type PointsDraft, pointsDraftProblems, pointsPreview, type PointsSettings } from '@tawsela/shared';
import { useId, useRef, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, Dialog, ErrorLine, LoadState, TextField } from '@/components/ui';
import { usePointsSettings, useSavePointsSettings } from '../api/settings';

/**
 * الإعدادات › النقاط (contract §8.16, §11 A21; rebuilt in D17): what earns a point, what a point pays,
 * and the minimum to spend [Owner, 2026-11-26: two settings, not one rate]. Each value is checked as
 * it is typed, the rule is previewed in words, and حفظ asks once more with the new rule.
 */
export function PointsSettingsPage() {
  const settings = usePointsSettings();
  if (settings.isPending || settings.isError) {
    return <LoadState error={settings.isError ? errorMessage(settings.error) : undefined} onRetry={() => void settings.refetch()} />;
  }
  return <PointsForm initial={settings.data} />;
}

/** A field with its problem under it, tied to it for screen readers. */
function Field({ label, value, step, problem, onChange }: { label: string; value: string; step: string; problem: string | null; onChange: (v: string) => void }) {
  const hint = useId();
  return (
    <div className="flex flex-col gap-1">
      <TextField
        label={label}
        type="number"
        min={0}
        step={step}
        value={value}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? hint : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {problem ? (
        <p id={hint} className="text-xs font-medium text-tw-danger">
          {problem}
        </p>
      ) : null}
    </div>
  );
}

function PointsForm({ initial }: { initial: PointsSettings }) {
  const save = useSavePointsSettings();
  const [draft, setDraft] = useState<PointsDraft>({ earnEvery: String(initial.earnEvery), pointValue: String(initial.pointValue), minimum: String(initial.minimum) });
  const [saved, setSaved] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const edits = useRef(0);
  const set = (k: keyof PointsDraft, v: string) => {
    edits.current++;
    setSaved(false);
    setDraft((d) => ({ ...d, [k]: v }));
  };

  const problems = pointsDraftProblems(draft);
  const ready = !problems.earnEvery && !problems.pointValue && !problems.minimum;
  const rules: PointsSettings = { earnEvery: Number(draft.earnEvery), pointValue: Number(draft.pointValue), minimum: Number(draft.minimum) };
  const preview = ready ? pointsPreview(rules) : null;
  const submit = () => {
    const sent = edits.current;
    save.mutate(rules, {
      onSuccess: () => {
        setConfirming(false);
        setSaved(edits.current === sent);
      },
    });
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold">النقاط</h1>
        <p className="text-sm text-tw-ink-2">
          يكسب العميل النقاط على المنتجات فقط بعد توصيل الطلب، ولا تُحسب رسوم التوصيل ولا ما دُفع بالنقاط. النقاط لا تنتهي.
        </p>
      </div>
      <section className="flex flex-col gap-4 rounded-2xl border border-tw-line p-5">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="كل كم ج.م = نقطة واحدة" step="0.01" value={draft.earnEvery} problem={problems.earnEvery} onChange={(v) => set('earnEvery', v)} />
          <Field label="قيمة النقطة (ج.م)" step="0.0001" value={draft.pointValue} problem={problems.pointValue} onChange={(v) => set('pointValue', v)} />
          <Field label="الحد الأدنى للاستبدال (نقطة)" step="1" value={draft.minimum} problem={problems.minimum} onChange={(v) => set('minimum', v)} />
        </div>
      </section>
      {preview ? (
        <section aria-labelledby="points-preview" className="flex flex-col gap-2 rounded-2xl bg-tw-50 p-5 text-sm">
          <h2 id="points-preview" className="font-bold">
            القاعدة بعد الحفظ
          </h2>
          <ul className="list-disc ps-5 leading-7">
            {preview.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          {preview.high ? <ErrorLine>{`يرجع للعميل ${preview.returnPercent}٪ من مشترياته: ده كتير، اتأكد إنه مقصود.`}</ErrorLine> : null}
        </section>
      ) : null}
      {save.error && !confirming ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <div className="flex items-center gap-4">
        <Button disabled={!ready} className="min-w-40" onClick={() => setConfirming(true)}>
          حفظ
        </Button>
        {saved ? (
          <p role="status" className="text-sm font-semibold text-tw-ok">
            تم حفظ التغييرات
          </p>
        ) : null}
      </div>
      {confirming && preview ? (
        <Dialog title="تأكيد قواعد النقاط" onClose={() => setConfirming(false)}>
          <ul className="list-disc ps-5 text-sm leading-7">
            {preview.lines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <p className="text-xs text-tw-ink-2">القاعدة الجديدة بتتطبق على الطلبات الجديدة؛ اللي اتطلب قبل كده بيكسب اللي اتحسب وقت الطلب.</p>
          {save.error ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
          <div className="flex items-center gap-3">
            <Button loading={save.isPending} onClick={submit} className="flex-1">
              تأكيد
            </Button>
            <button type="button" onClick={() => setConfirming(false)} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-danger">
              إلغاء
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
