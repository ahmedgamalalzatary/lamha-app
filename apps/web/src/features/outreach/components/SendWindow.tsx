'use client';

import {
  type JobProgress,
  NAME_TOKEN,
  OUTREACH_BODY_LIMIT,
  OUTREACH_SKIP_LABELS,
  OUTREACH_SKIPS,
  OUTREACH_TITLE_LIMIT,
  type OutreachInput,
  type OutreachPreview,
  type OutreachSent,
  outreachProblem,
  REMINDER_TEXT,
} from '@tawsela/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/core/api/client';
import { useId, useRef, useState } from 'react';
import { Button, Dialog, ErrorLine, SelectField, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useCoupons } from '@/features/offers/api/offers';
import { usePreviewOutreach, useSendOutreach } from '../api/outreach';
import { useCan } from '@/features/auth/permissions';

/** The left-out customers listed in the window; the counts above cover the rest. */
const SKIPPED_SHOWN = 50;

/** The coupon picker: codes that work now. */
function CouponPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const coupons = useCoupons();
  const live = (coupons.data ?? []).filter((c) => c.status === 'active');
  return (
    <SelectField
      label="كوبون (اختياري)"
      value={value}
      options={[{ value: '', label: 'من غير كوبون' }, ...live.map((c) => ({ value: String(c.id), label: `${c.code} — ${c.title}` }))]}
      onChange={onChange}
    />
  );
}

function Review({ preview, reminder }: { preview: OutreachPreview; reminder: boolean }) {
  const shown = preview.skipped.slice(0, SKIPPED_SHOWN);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p className="text-base font-bold">
        هيوصل لـ {preview.reach} من {preview.total}
      </p>
      {preview.duplicate ? <ErrorLine>{reminder ? 'الكوبون ده اتبعتله تذكير النهارده' : 'الإشعار ده اتبعت للعملاء دول النهارده'}</ErrorLine> : null}
      {!preview.duplicate && preview.reach === 0 ? <ErrorLine>مفيش حد هيوصله الإشعار ده.</ErrorLine> : null}
      {preview.skipped.length ? (
        <>
          <ul className="flex flex-col gap-1 text-tw-ink-2">
            {OUTREACH_SKIPS.filter((r) => preview.counts[r] > 0).map((r) => (
              <li key={r}>
                {OUTREACH_SKIP_LABELS[r]}: {preview.counts[r]}
              </li>
            ))}
          </ul>
          <details>
            <summary className="cursor-pointer font-semibold">مين مش هيوصله</summary>
            <ul aria-label="اللي مش هيوصلهم" className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto">
              {shown.map((s) => (
                <li key={s.id}>
                  {s.name || 'حساب مش موجود'} <span dir="ltr">{s.phone}</span>
                  {' — '}
                  {OUTREACH_SKIP_LABELS[s.reason]}
                </li>
              ))}
              {preview.skipped.length > shown.length ? <li className="text-tw-ink-2">و{preview.skipped.length - shown.length} كمان</li> : null}
            </ul>
          </details>
        </>
      ) : null}
      {preview.sample ? (
        <div className="rounded-xl border border-tw-line bg-tw-input p-3">
          <p className="text-xs text-tw-ink-2">هيظهر كده:</p>
          <p className="font-semibold">{preview.sample.title}</p>
          <p className="whitespace-pre-line">{preview.sample.body}</p>
        </div>
      ) : null}
    </div>
  );
}

/**
 * The unified send window (D13): a push and a الإشعارات entry to customers picked from a report (or
 * the whole report), with an optional coupon; or a coupon's reminder to its linked customers who
 * have not used it. It shows who gets it and who is left out before sending, and asks once more for
 * a large audience.
 */
export function SendWindow({ userIds, reminder, onClose }: { userIds?: number[]; reminder?: { id: number; code: string }; onClose: () => void }) {
  const bodyId = useId();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const [title, setTitle] = useState(reminder ? REMINDER_TEXT.title : '');
  const [body, setBody] = useState(reminder ? REMINDER_TEXT.body : '');
  const [couponId, setCouponId] = useState('');
  const [step, setStep] = useState<'compose' | 'review'>('compose');
  const [confirming, setConfirming] = useState(false);
  const [sent, setSent] = useState<OutreachSent | null>(null);
  const preview = usePreviewOutreach();
  const send = useSendOutreach();
  // The send answers at once with a job; the window follows the job every 2 s until it is done.
  const job = useQuery({
    queryKey: ['admin', 'job', sent?.jobId],
    enabled: sent?.jobId != null,
    queryFn: () => api.request<JobProgress>(`/admin/jobs/${sent!.jobId}`),
    // A failed progress request says nothing about the send itself (the worker keeps going), so keep
    // asking; only the job's own status can say it stopped.
    refetchInterval: (query) => {
      if (query.state.status === 'error') return 5000;
      const state = query.state.data?.status;
      return state === 'queued' || state === 'running' ? 2000 : false;
    },
    retry: false,
  });
  const jobStatus = job.data?.status ?? (sent ? 'queued' : null);
  const sendingFailed = jobStatus === 'failed';
  const progressUnknown = sent !== null && job.isError;

  const input = (): OutreachInput =>
    reminder ? { reminderOf: reminder.id, title, body } : { userIds: userIds ?? [], title, body, couponId: couponId ? Number(couponId) : null };
  const ready = outreachProblem({ title, body, recipients: reminder ? 1 : (userIds?.length ?? 0) }) === null;

  const addName = () => {
    const at = bodyRef.current?.selectionStart ?? body.length;
    setBody((b) => (b.slice(0, at) + NAME_TOKEN + b.slice(at)).slice(0, OUTREACH_BODY_LIMIT));
  };
  // What the preview was for: the send goes with exactly that, even if the text or the table's rows
  // changed while it was on its way.
  const [reviewed, setReviewed] = useState<OutreachInput | null>(null);
  const review = () => {
    setConfirming(false);
    send.reset();
    const asked = input();
    preview.mutate(asked, {
      onSuccess: () => {
        setReviewed(asked);
        setStep('review');
      },
    });
  };
  const submit = (confirmed: boolean) => {
    if (!reviewed) return;
    if (preview.data?.large && !confirmed) return setConfirming(true);
    send.mutate({ ...reviewed, confirmed }, { onSuccess: setSent });
  };

  const heading = reminder ? `تذكير ${reminder.code}` : 'إرسال إشعار';
  if (sent) {
    return (
      <Dialog title={heading} onClose={onClose}>
        {sendingFailed ? (
          <ErrorLine>الإرسال وقف — حاول تاني</ErrorLine>
        ) : jobStatus === 'done' || sent.jobId === null ? (
          <p role="status" className="text-sm font-semibold text-tw-ok">
            اتبعت لـ {sent.sent} عميل{sent.linked ? `، واتربط بالكوبون ${sent.linked}` : ''}
          </p>
        ) : (
          <p role="status" className="text-sm font-semibold text-tw-ok">
            بيتبعت لـ {sent.sent} عميل…
          </p>
        )}
        {progressUnknown && !sendingFailed && jobStatus !== 'done' ? (
          <p className="text-xs text-tw-ink opacity-60">مش قادرين نعرف التقدم دلوقتي، بنحاول تاني. الإرسال نفسه شغال في الخلفية.</p>
        ) : null}
        <Button onClick={onClose}>تمام</Button>
      </Dialog>
    );
  }

  return (
    <Dialog title={heading} onClose={onClose}>
      {step === 'compose' ? (
        <>
          <TextField label="العنوان" value={title} maxLength={OUTREACH_TITLE_LIMIT} onChange={(e) => setTitle(e.target.value)} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor={bodyId} className="text-sm font-medium text-tw-ink">
              النص
            </label>
            <textarea
              id={bodyId}
              ref={bodyRef}
              rows={4}
              maxLength={OUTREACH_BODY_LIMIT}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              className="rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
            />
            <div className="flex items-center justify-between gap-2 text-xs text-tw-ink-2">
              <span>{NAME_TOKEN} بيتكتب مكانه اسم كل عميل</span>
              <button type="button" onClick={addName} className="font-semibold text-tw-700 hover:underline">
                إضافة {NAME_TOKEN}
              </button>
            </div>
          </div>
          {reminder ? null : <CouponPicker value={couponId} onChange={setCouponId} />}
          {preview.isError ? <ErrorLine>{errorMessage(preview.error)}</ErrorLine> : null}
          <div className="flex items-center gap-3">
            <Button disabled={!ready} loading={preview.isPending} onClick={review} className="flex-1">
              التالي
            </Button>
            <button type="button" onClick={onClose} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
              إلغاء
            </button>
          </div>
        </>
      ) : preview.data ? (
        <>
          <Review preview={preview.data} reminder={!!reminder} />
          {confirming ? <ErrorLine>هيوصل لـ {preview.data.reach} عميل. متأكد؟</ErrorLine> : null}
          {send.isError ? <ErrorLine>{errorMessage(send.error)}</ErrorLine> : null}
          <div className="flex items-center gap-3">
            {confirming ? (
              <Button tone="danger" loading={send.isPending} onClick={() => submit(true)} className="flex-1">
                تأكيد الإرسال
              </Button>
            ) : (
              <Button disabled={preview.data.duplicate || preview.data.reach === 0} loading={send.isPending} onClick={() => submit(false)} className="flex-1">
                إرسال
              </Button>
            )}
            <button type="button" onClick={() => setStep('compose')} className="h-11 flex-1 rounded-full text-sm font-semibold text-tw-ink-2">
              رجوع
            </button>
          </div>
        </>
      ) : null}
    </Dialog>
  );
}

/** "إرسال إشعار" over a customer table: the picked rows, or all of them when none is picked. */
export function SendButton({ all, picked }: { all: number[]; picked: (string | number)[] }) {
  const [open, setOpen] = useState(false);
  const can = useCan();
  // Rows picked under another period and gone from the table are not sent to.
  const shown = new Set(all);
  const chosen = picked.map(Number).filter((id) => shown.has(id));
  const ids = chosen.length ? chosen : all;
  if (!all.length || !can('outreach.send')) return null;
  return (
    <>
      <Button tone="soft" onClick={() => setOpen(true)}>
        {chosen.length ? `إرسال إشعار للمختارين (${chosen.length})` : `إرسال إشعار للكل (${all.length})`}
      </Button>
      {open ? <SendWindow userIds={ids} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
