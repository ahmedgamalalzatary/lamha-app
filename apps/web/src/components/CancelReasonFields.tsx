'use client';

import { CANCEL_NOTE_LIMIT, type CancelReason, cancelProblem, cancelReasonLabel } from '@tawsela/shared';
import { useId } from 'react';
import { SelectField } from './ui';

export interface ReasonValue {
  reason: CancelReason | '';
  note: string;
}

export const NO_REASON: ReasonValue = { reason: '', note: '' };

/** The reason is on its list, and "غير ذلك" says what it was (D1). */
export const reasonReady = (list: readonly CancelReason[], v: ReasonValue) => v.reason !== '' && cancelProblem(list, v) === null;

/** D1: "السبب" from a fixed list and "ملاحظات"; "غير ذلك" needs the note. */
export function CancelReasonFields({ reasons, value, onChange }: { reasons: readonly CancelReason[]; value: ReasonValue; onChange: (v: ReasonValue) => void }) {
  const noteId = useId();
  const options = [{ value: '' as const, label: 'اختار السبب' }, ...reasons.map((r) => ({ value: r, label: cancelReasonLabel(r) }))];
  return (
    <>
      <SelectField<CancelReason | ''> label="السبب" value={value.reason} options={options} onChange={(reason) => onChange({ ...value, reason })} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={noteId} className="text-sm font-medium text-tw-ink">
          ملاحظات
        </label>
        <textarea
          id={noteId}
          value={value.note}
          maxLength={CANCEL_NOTE_LIMIT}
          rows={3}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          className="rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
        />
        {value.reason === 'other' && !value.note.trim() ? <p className="text-xs text-tw-danger">اكتب السبب</p> : null}
      </div>
    </>
  );
}
