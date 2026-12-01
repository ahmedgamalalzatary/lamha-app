'use client';

import { cairoDay, DEFAULT_REPORT_PRESET, EXPENSE_AMOUNT_MAX, EXPENSE_NOTES_LIMIT, type Expense, expenseProblem, formatMoney, presetPeriod, type ReportPeriod } from '@tawsela/shared';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { ImageField, useUploading } from '@/components/ImageField';
import { Button, ConfirmDialog, Dialog, DialogActions, ErrorLine, SelectField, TextField } from '@/components/ui';
import { mediaUrl } from '@/core/api/client';
import { errorMessage } from '@/core/api/error-message';
import { ExportButton } from '@/features/reports/components/ExportButton';
import { KpiCards } from '@/features/reports/components/KpiCards';
import { PeriodPicker } from '@/features/reports/components/PeriodPicker';
import { ReportBody } from '@/features/reports/components/ReportBody';
import { type ReportColumn, ReportTable } from '@/features/reports/components/ReportTable';
import { useZones } from '@/features/zones/api/zones';
import { useExpenseCategories, useExpenses, useRemoveExpense, useSaveExpense } from '../api/expenses';

const TITLE = 'المصاريف';

/** What the table and Excel show; the page adds the receipt link and the buttons. */
const COLUMNS: ReportColumn<Expense>[] = [
  { key: 'day', label: 'اليوم', value: (e) => e.day },
  { key: 'category', label: 'القسم', value: (e) => e.category.name },
  { key: 'amount', label: 'المبلغ', kind: 'money', value: (e) => e.amount },
  { key: 'zone', label: 'المنطقة', value: (e) => e.zone?.name ?? null },
  { key: 'notes', label: 'ملاحظات', value: (e) => e.notes },
  { key: 'by', label: 'أضافه', value: (e) => e.by?.name ?? null },
];

/**
 * المصاريف (D7) [Open: not in Tawsilty's captures; names and layout ours]: what the app spent in the
 * period, by the day it was spent, with its category, zone, notes and receipt; add, edit and delete
 * (each in سجل التغييرات), and Excel.
 */
export function ExpensesPage() {
  const [today] = useState(() => cairoDay(new Date()));
  const [period, setPeriod] = useState<ReportPeriod>(() => presetPeriod(DEFAULT_REPORT_PRESET, today));
  const [categoryId, setCategoryId] = useState('');
  const categories = useExpenseCategories();
  const list = useExpenses(period, categoryId ? Number(categoryId) : null);
  const remove = useRemoveExpense();
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const page = list.data;

  const columns: ReportColumn<Expense>[] = [
    ...COLUMNS,
    {
      key: 'receipt',
      label: 'الإيصال',
      value: (e) => (e.receipt ? 'إيصال' : null),
      render: (e) =>
        e.receipt ? (
          <a href={mediaUrl(e.receipt)} target="_blank" rel="noreferrer" className="font-semibold text-tw-700 underline">
            إيصال
          </a>
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      label: 'العمليات',
      value: () => null,
      render: (e) => (
        <div className="flex items-center gap-2">
          <Button tone="soft" aria-label={`تعديل مصروف ${e.category.name} ${e.day}`} onClick={() => setEditing(e)}>
            تعديل
          </Button>
          <Button tone="soft" aria-label={`حذف مصروف ${e.category.name} ${e.day}`} onClick={() => setRemoving(e)}>
            حذف
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-2xl font-bold">{TITLE}</h1>
        <div className="flex flex-wrap items-end gap-3">
          <PeriodPicker value={period} onChange={setPeriod} today={today} />
          <ExportButton title={TITLE} period={period} columns={COLUMNS} rows={page?.expenses ?? []} stale={list.isPlaceholderData} />
          <Button disabled={!categories.data?.length} onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            إضافة مصروف
          </Button>
        </div>
      </div>
      {categories.data && !categories.data.length ? (
        <p className="text-sm text-tw-ink-2">
          ضيف قسم الأول من{' '}
          <Link href="/expenses/categories" className="font-semibold text-tw-700 underline">
            أقسام المصاريف
          </Link>
          .
        </p>
      ) : null}
      <div className="w-full sm:max-w-xs">
        <SelectField
          label="القسم"
          value={categoryId}
          options={[{ value: '', label: 'كل الأقسام' }, ...(categories.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]}
          onChange={setCategoryId}
        />
      </div>
      {remove.isError ? <ErrorLine>{errorMessage(remove.error)}</ErrorLine> : null}
      <ReportBody query={list}>
        {page ? (
          <>
            <KpiCards
              items={[
                { label: 'إجمالي المصاريف', value: page.total, kind: 'money' },
                { label: 'عدد المصاريف', value: page.expenses.length },
              ]}
            />
            <ReportTable columns={columns} rows={page.expenses} rowKey={(e) => e.id} />
          </>
        ) : null}
      </ReportBody>
      {editing ? <ExpenseDialog expense={editing === 'new' ? null : editing} today={today} onClose={() => setEditing(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title="حذف المصروف"
          message={`هيتحذف مصروف ${formatMoney(removing.amount)} (${removing.category.name}) يوم ${removing.day}.`}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

function ExpenseDialog({ expense, today, onClose }: { expense: Expense | null; today: string; onClose: () => void }) {
  const save = useSaveExpense();
  const categories = useExpenseCategories();
  const zones = useZones();
  const { uploading, onBusyChange } = useUploading();
  const [categoryId, setCategoryId] = useState(expense ? String(expense.category.id) : '');
  const [amount, setAmount] = useState(expense ? String(expense.amount) : '');
  const [day, setDay] = useState(expense?.day ?? today);
  const [zoneId, setZoneId] = useState(expense?.zone ? String(expense.zone.id) : '');
  const [notes, setNotes] = useState(expense?.notes ?? '');
  const [receipt, setReceipt] = useState<string | null>(expense?.receipt ?? null);

  const body = { categoryId: Number(categoryId), amount: Number(amount), day, zoneId: zoneId ? Number(zoneId) : null, notes: notes.trim(), receipt };
  const ready = categoryId !== '' && amount.trim() !== '' && expenseProblem(body, today) === null && !uploading;

  return (
    <Dialog title={expense ? 'تعديل مصروف' : 'إضافة مصروف'} onClose={onClose}>
      <SelectField
        label="القسم"
        value={categoryId}
        options={[{ value: '', label: 'اختار' }, ...(categories.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]}
        onChange={setCategoryId}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="المبلغ (ج.م)" type="number" min={0.01} max={EXPENSE_AMOUNT_MAX} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <TextField label="اليوم" type="date" max={today} value={day} onChange={(e) => setDay(e.target.value)} />
      </div>
      <SelectField
        label="المنطقة (اختياري)"
        value={zoneId}
        options={[{ value: '', label: 'من غير منطقة' }, ...(zones.data ?? []).map((z) => ({ value: String(z.id), label: z.name }))]}
        onChange={setZoneId}
      />
      <TextField label="ملاحظات (اختياري)" value={notes} maxLength={EXPENSE_NOTES_LIMIT} onChange={(e) => setNotes(e.target.value)} />
      <ImageField label="صورة الإيصال (اختياري)" value={receipt} onChange={setReceipt} onBusyChange={onBusyChange} />
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={ready} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: expense?.id ?? null, body }, { onSuccess: onClose })} />
    </Dialog>
  );
}
