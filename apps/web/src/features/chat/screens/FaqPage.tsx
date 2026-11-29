'use client';

import { type AdminFaq, FAQ_LIMITS, faqProblem } from '@tawsela/shared';
import { ArrowDown, ArrowUp, CircleHelp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ConfirmDialog, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, Switch, TextField } from '@/components/ui';
import { useCreateFaq, useDeleteFaq, useFaqs, useOrderFaqs, useUpdateFaq } from '../api/chat';

type Editing = { faq: AdminFaq | null } | null;

/**
 * الإعدادات › الأسئلة المتكررة (L12 #15) [Open: name and layout ours]: the questions the app's المساعدة
 * shows under "أسئلة بتتكرر", in this order. Add, edit, show or hide, move, delete; each change is in
 * سجل التغييرات.
 */
export function FaqPage() {
  const faqs = useFaqs();
  const update = useUpdateFaq();
  const order = useOrderFaqs();
  const remove = useDeleteFaq();
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<AdminFaq | null>(null);

  if (faqs.isPending || faqs.isError) {
    return <LoadState error={faqs.isError ? errorMessage(faqs.error) : undefined} onRetry={() => void faqs.refetch()} />;
  }
  const list = faqs.data;
  const move = (i: number, by: -1 | 1) => {
    const ids = list.map((f) => f.id);
    [ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!];
    order.mutate(ids);
  };
  const failed = update.error ?? order.error ?? remove.error;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">الأسئلة المتكررة</h1>
          <p className="text-sm text-tw-ink-2">تظهر في التطبيق في صفحة «المساعدة» تحت «أسئلة بتتكرر»، بنفس الترتيب.</p>
        </div>
        <Button onClick={() => setEditing({ faq: null })}>
          <Plus className="size-4" aria-hidden />
          إضافة سؤال
        </Button>
      </div>
      {failed ? <ErrorLine>{errorMessage(failed)}</ErrorLine> : null}
      {list.length === 0 ? (
        <EmptyState icon={CircleHelp} title="لا توجد أسئلة بعد" />
      ) : (
        <ol className="flex flex-col overflow-hidden rounded-xl border border-tw-line">
          {list.map((f, i) => (
            <li key={f.id} aria-label={f.question} className="flex items-start gap-4 border-b border-tw-line px-4 py-3 last:border-b-0">
              <div className="flex flex-col">
                <IconButton label={`نقل «${f.question}» لأعلى`} disabled={i === 0 || order.isPending} onClick={() => move(i, -1)}>
                  <ArrowUp className="size-4" aria-hidden />
                </IconButton>
                <IconButton label={`نقل «${f.question}» لأسفل`} disabled={i === list.length - 1 || order.isPending} onClick={() => move(i, 1)}>
                  <ArrowDown className="size-4" aria-hidden />
                </IconButton>
              </div>
              <div className={`min-w-0 flex-1 ${f.active ? '' : 'opacity-60'}`}>
                <p className="font-semibold">{f.question}</p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-tw-ink-2">{f.answer}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Switch label="ظاهر" checked={f.active} disabled={update.isPending} onChange={(active) => update.mutate({ id: f.id, active })} />
                <IconButton label={`تعديل «${f.question}»`} onClick={() => setEditing({ faq: f })}>
                  <Pencil className="size-4" aria-hidden />
                </IconButton>
                <IconButton label={`حذف «${f.question}»`} onClick={() => setDeleting(f)}>
                  <Trash2 className="size-4 text-tw-danger" aria-hidden />
                </IconButton>
              </div>
            </li>
          ))}
        </ol>
      )}
      {editing ? <FaqDialog faq={editing.faq} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="حذف السؤال"
          message={`سيختفي «${deleting.question}» من التطبيق.`}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null) })}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}

function FaqDialog({ faq, onClose }: { faq: AdminFaq | null; onClose: () => void }) {
  const create = useCreateFaq();
  const update = useUpdateFaq();
  const answerId = useId();
  const [question, setQuestion] = useState(faq?.question ?? '');
  const [answer, setAnswer] = useState(faq?.answer ?? '');
  const busy = create.isPending || update.isPending;
  const error = create.error ?? update.error;
  const save = () => {
    const input = { question: question.trim(), answer: answer.trim() };
    if (faq) update.mutate({ id: faq.id, ...input }, { onSuccess: onClose });
    else create.mutate(input, { onSuccess: onClose });
  };
  return (
    <Dialog title={faq ? 'تعديل السؤال' : 'إضافة سؤال'} onClose={onClose}>
      <TextField label="السؤال" value={question} maxLength={FAQ_LIMITS.question} onChange={(e) => setQuestion(e.target.value)} autoFocus />
      <div className="flex flex-col gap-1.5">
        <label htmlFor={answerId} className="text-sm font-medium text-tw-ink">
          الإجابة
        </label>
        <textarea
          id={answerId}
          value={answer}
          maxLength={FAQ_LIMITS.answer}
          rows={5}
          onChange={(e) => setAnswer(e.target.value)}
          className="resize-none rounded-xl bg-tw-input px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-tw/40"
        />
      </div>
      {error ? <ErrorLine>{errorMessage(error)}</ErrorLine> : null}
      <DialogActions ready={faqProblem({ question, answer }) === null} busy={busy} onSave={save} onClose={onClose} />
    </Dialog>
  );
}
