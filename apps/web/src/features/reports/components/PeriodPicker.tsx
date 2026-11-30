'use client';

import { cairoDay, periodProblem, presetOf, presetPeriod, REPORT_PRESET_LABELS, REPORT_PRESETS, type ReportPeriod, type ReportPreset } from '@tawsela/shared';
import { useId, useState } from 'react';
import { ErrorLine, SelectField } from '@/components/ui';

const PROBLEMS = {
  date: 'اختار التاريخين',
  order: 'تاريخ البداية بعد تاريخ النهاية',
  future: 'التاريخ بعد النهارده',
  long: 'الفترة أطول من سنة',
} as const;

const OPTIONS = REPORT_PRESETS.map((p) => ({ value: p, label: REPORT_PRESET_LABELS[p] }));

function DateField({ label, value, max, onChange }: { label: string; value: string; max: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium text-tw-ink">
        {label}
      </label>
      <input id={id} type="date" value={value} max={max} onChange={(e) => onChange(e.target.value)} className="h-12 rounded-xl bg-tw-input px-4 text-sm outline-none focus:ring-2 focus:ring-tw/40" />
    </div>
  );
}

/**
 * The reports' period (D0): a preset, or "من تاريخ لتاريخ" with two dates. Cairo days, ending today
 * by default. Only a period the API takes is sent up; a wrong one says why.
 */
export function PeriodPicker({ value, onChange, today = cairoDay(new Date()) }: { value: ReportPeriod; onChange: (p: ReportPeriod) => void; today?: string }) {
  const [preset, setPreset] = useState<ReportPreset>(() => presetOf(value, today));
  const [draft, setDraft] = useState<ReportPeriod>(value);
  const problem = preset === 'custom' ? periodProblem(draft, today) : null;

  const pick = (p: ReportPreset) => {
    setPreset(p);
    if (p === 'custom') {
      setDraft(value);
      return;
    }
    onChange(presetPeriod(p, today));
  };
  const edit = (next: ReportPeriod) => {
    setDraft(next);
    if (!periodProblem(next, today)) onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label="الفترة" value={preset} options={OPTIONS} onChange={pick} />
        {preset === 'custom' ? (
          <>
            <DateField label="من" value={draft.from} max={today} onChange={(from) => edit({ ...draft, from })} />
            <DateField label="إلى" value={draft.to} max={today} onChange={(to) => edit({ ...draft, to })} />
          </>
        ) : null}
      </div>
      {problem ? <ErrorLine>{PROBLEMS[problem]}</ErrorLine> : null}
    </div>
  );
}
