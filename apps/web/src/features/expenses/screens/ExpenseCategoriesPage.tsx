'use client';

import { EXPENSE_CATEGORY_NAME_LIMIT, type ExpenseCategory, expenseCategoryProblem } from '@tawsela/shared';
import { useState } from 'react';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, Dialog, DialogActions, ErrorLine, LoadState, TextField } from '@/components/ui';
import { errorMessage } from '@/core/api/error-message';
import { useExpenseCategories, useRemoveCategory, useSaveCategory } from '../api/expenses';

/**
 * المصاريف › أقسام المصاريف (D7; owner: the Admin makes the categories) [Open: layout ours]: add,
 * rename, and delete one that has no expenses.
 */
export function ExpenseCategoriesPage() {
  const categories = useExpenseCategories();
  const add = useSaveCategory();
  const remove = useRemoveCategory();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<ExpenseCategory | null>(null);
  const [removing, setRemoving] = useState<ExpenseCategory | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">أقسام المصاريف</h1>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ id: null, name: name.trim() }, { onSuccess: () => setName('') });
        }}
      >
        <div className="w-full max-w-sm">
          <TextField label="قسم جديد" value={name} maxLength={EXPENSE_CATEGORY_NAME_LIMIT} disabled={add.isPending} onChange={(e) => setName(e.target.value)} placeholder="إيجار، مرتبات، إعلانات…" />
        </div>
        <Button type="submit" disabled={expenseCategoryProblem(name) !== null} loading={add.isPending}>
          إضافة القسم
        </Button>
      </form>
      {add.isError ? <ErrorLine>{errorMessage(add.error)}</ErrorLine> : null}
      {remove.isError ? <ErrorLine>{errorMessage(remove.error)}</ErrorLine> : null}

      {categories.isPending || categories.isError ? (
        <LoadState error={categories.isError ? errorMessage(categories.error) : undefined} onRetry={() => void categories.refetch()} />
      ) : categories.data.length === 0 ? (
        <p className="text-sm text-tw-ink-2">لسه مفيش أقسام.</p>
      ) : (
        <DataTable
          label="أقسام المصاريف"
          rows={categories.data}
          rowKey={(c) => c.id}
          columns={[
            { key: 'name', label: 'القسم', value: (c) => c.name, render: (c) => <span className="font-semibold">{c.name}</span> },
            { key: 'uses', label: 'عدد المصاريف', kind: 'number', value: (c) => c.uses },
            {
              key: 'actions',
              label: 'العمليات',
              render: (c) => (
                <div className="-my-1 flex items-center gap-2">
                  <Button tone="soft" className="h-9 px-4" aria-label={`تعديل ${c.name}`} onClick={() => setRenaming(c)}>
                    تعديل
                  </Button>
                  {/* One with expenses stays: they would lose their category. */}
                  <Button tone="soft" className="h-9 px-4" aria-label={`حذف ${c.name}`} disabled={c.uses > 0} title={c.uses > 0 ? 'عليه مصاريف' : undefined} onClick={() => setRemoving(c)}>
                    حذف
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      {renaming ? <RenameDialog category={renaming} onClose={() => setRenaming(null)} /> : null}
      {removing ? (
        <ConfirmDialog
          title="حذف القسم"
          message={`هيتحذف قسم ${removing.name}.`}
          busy={remove.isPending}
          onConfirm={() => remove.mutate(removing.id, { onSettled: () => setRemoving(null) })}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </div>
  );
}

function RenameDialog({ category, onClose }: { category: ExpenseCategory; onClose: () => void }) {
  const save = useSaveCategory();
  const [name, setName] = useState(category.name);
  return (
    <Dialog title={`تعديل ${category.name}`} onClose={onClose}>
      <TextField label="اسم القسم" value={name} maxLength={EXPENSE_CATEGORY_NAME_LIMIT} onChange={(e) => setName(e.target.value)} />
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions ready={expenseCategoryProblem(name) === null} busy={save.isPending} onClose={onClose} onSave={() => save.mutate({ id: category.id, name: name.trim() }, { onSuccess: onClose })} />
    </Dialog>
  );
}
