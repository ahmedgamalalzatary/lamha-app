'use client';

import {
  adjustProblem,
  type CustomerAccount,
  formatMoney,
  POINTS_ADJUST_MAX,
  pointsAdjustProblem,
  WALLET_ADJUST_MAX,
  WALLET_NOTE_LIMIT,
  type WalletKind,
} from '@tawsela/shared';
import { Ban, Bell, BellOff, CircleCheck, Star, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { DataTable } from '@/components/DataTable';
import { ConfirmDialog, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, Pill, TextField } from '@/components/ui';
import { useCan } from '@/features/auth/permissions';
import { useAdjustPoints, useAdjustWallet, useCustomers, useSetCustomerDisabled } from '../api/customers';

const DATE = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' });

/**
 * العملاء (contract §11 A3, A5): the customers in the orders-table look with their wallet balance; the
 * wallet button adds or deducts with a reason, never below 0 [Owner, 2026-11-26]. إيقاف bans a customer and تفعيل lets
 * them back in (owner, 2026-12-31). [Open] Tawsilty's page is not captured; the profile comes later.
 */
export function CustomersPage() {
  const [query, setQuery] = useState('');
  const customers = useCustomers(query);
  const [adjusting, setAdjusting] = useState<CustomerAccount | null>(null);
  const [pointing, setPointing] = useState<CustomerAccount | null>(null);
  const [banning, setBanning] = useState<CustomerAccount | null>(null);
  const ban = useSetCustomerDisabled();
  const can = useCan();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">العملاء</h1>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث بالاسم أو رقم الهاتف أو البريد"
        aria-label="ابحث بالاسم أو رقم الهاتف أو البريد"
        className="h-11 w-full rounded-xl sm:max-w-sm bg-tw-input px-4 text-sm outline-none focus:ring-2 focus:ring-tw/40"
      />

      {ban.isError ? <ErrorLine>{errorMessage(ban.error)}</ErrorLine> : null}
      {customers.isPending || customers.isError ? (
        <LoadState error={customers.isError ? errorMessage(customers.error) : undefined} onRetry={() => void customers.refetch()} />
      ) : customers.data.length === 0 ? (
        <EmptyState icon={Users} title="لا يوجد عملاء" />
      ) : (
        <DataTable
          label="العملاء"
          rows={customers.data}
          rowKey={(c) => c.id}
          columns={[
            { key: 'name', label: 'الاسم', value: (c) => c.name, render: (c) => <span className="font-semibold">{c.name}</span> },
            {
              key: 'notify',
              label: '🔔',
              value: (c) => (c.canNotify ? 1 : 0),
              // D1: a push can reach them (a phone registered, notifications on).
              render: (c) =>
                c.canNotify ? (
                  <Bell role="img" aria-label="يوصله إشعارات" className="size-4 text-tw-ok" />
                ) : (
                  <BellOff role="img" aria-label="لا يوصله إشعارات" className="size-4 text-tw-ink-2" />
                ),
            },
            { key: 'phone', label: 'رقم الهاتف', value: (c) => c.phone, render: (c) => <span dir="ltr">{c.phone}</span> },
            { key: 'email', label: 'البريد الإلكتروني', value: (c) => c.email, render: (c) => (c.email ? <span dir="ltr">{c.email}</span> : '—') },
            { key: 'wallet', label: 'رصيد المحفظة', kind: 'money', value: (c) => c.walletBalance, render: (c) => <span className="font-semibold">{formatMoney(c.walletBalance)}</span> },
            { key: 'points', label: 'النقاط', kind: 'number', value: (c) => c.pointsBalance, render: (c) => <span className="font-semibold">{c.pointsBalance} نقطة</span> },
            { key: 'account', label: 'الحساب', value: (c) => (c.disabled ? 'موقوف' : 'نشط'), render: (c) => (c.disabled ? <Pill tone="danger">موقوف</Pill> : <Pill tone="ok">نشط</Pill>) },
            { key: 'joined', label: 'تاريخ التسجيل', value: (c) => c.createdAt, render: (c) => DATE.format(new Date(c.createdAt)) },
            {
              key: 'actions',
              label: 'العمليات',
              render: (c) => (
                <div className="-my-1 flex items-center gap-1">
                  {can('wallets.adjust') ? (
                    <IconButton label={`تعديل رصيد ${c.name}`} onClick={() => setAdjusting(c)}>
                      <Wallet className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {can('points.adjust') ? (
                    <IconButton label={`تعديل نقاط ${c.name}`} onClick={() => setPointing(c)}>
                      <Star className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {can('customers.disable') ? (
                    <IconButton label={`${c.disabled ? 'تفعيل' : 'إيقاف'} حساب ${c.name}`} onClick={() => setBanning(c)}>
                      {c.disabled ? <CircleCheck className="size-4" aria-hidden /> : <Ban className="size-4" aria-hidden />}
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}

      {adjusting ? <AdjustWallet customer={adjusting} onClose={() => setAdjusting(null)} /> : null}
      {pointing ? <AdjustPoints customer={pointing} onClose={() => setPointing(null)} /> : null}
      {banning ? (
        <ConfirmDialog
          title={banning.disabled ? 'تفعيل الحساب' : 'إيقاف الحساب'}
          message={
            banning.disabled
              ? `سيستطيع ${banning.name} الدخول والطلب مرة أخرى.`
              : `سيخرج ${banning.name} من التطبيق فوراً ولن يستطيع الدخول. رصيده ونقاطه وطلباته تفضل كما هي، والطلب الشغال يكمل.`
          }
          busy={ban.isPending}
          onConfirm={() => ban.mutate({ id: banning.id, disabled: !banning.disabled }, { onSettled: () => setBanning(null) })}
          onClose={() => setBanning(null)}
        />
      ) : null}
    </div>
  );
}

/** Points: إضافة or خصم, whole points and the reason, which the customer sees in نقاطي [Derived]. */
function AdjustPoints({ customer, onClose }: { customer: CustomerAccount; onClose: () => void }) {
  const adjust = useAdjustPoints();
  const [kind, setKind] = useState<WalletKind>('add');
  const [points, setPoints] = useState('');
  const [note, setNote] = useState('');
  const input = { kind, points: Number(points), note };
  // A deduction over the balance is left to the server, which answers with the reason.
  const problem = points.trim() ? pointsAdjustProblem(input, Number.POSITIVE_INFINITY) : 'points';

  const save = async () => {
    try {
      await adjust.mutateAsync({ id: customer.id, ...input, note: note.trim() });
      onClose();
    } catch {
      // Shown under the fields.
    }
  };

  return (
    <Dialog title={`نقاط ${customer.name}`} onClose={onClose}>
      <p className="text-sm text-tw-ink-2">الرصيد الحالي: {customer.pointsBalance} نقطة</p>
      <KindChoice kind={kind} onChange={setKind} />
      <TextField label="عدد النقاط" type="number" inputMode="numeric" min={1} max={POINTS_ADJUST_MAX} step={1} value={points} onChange={(e) => setPoints(e.target.value)} />
      <TextField label="السبب" maxLength={WALLET_NOTE_LIMIT} value={note} onChange={(e) => setNote(e.target.value)} />
      {adjust.isError ? <ErrorLine>{errorMessage(adjust.error)}</ErrorLine> : null}
      <DialogActions ready={problem === null} busy={adjust.isPending} onSave={() => void save()} onClose={onClose} />
    </Dialog>
  );
}

function KindChoice({ kind, onChange }: { kind: WalletKind; onChange: (k: WalletKind) => void }) {
  return (
    <div role="radiogroup" aria-label="نوع الحركة" className="flex gap-2">
      {(['add', 'deduct'] as const).map((k) => (
        <label key={k} className={`flex flex-1 items-center gap-2 rounded-lg border border-tw-line px-3 py-2 text-sm ${kind === k ? 'bg-tw-50' : ''}`}>
          <input type="radio" name="kind" checked={kind === k} onChange={() => onChange(k)} className="accent-tw" />
          {k === 'add' ? 'إضافة' : 'خصم'}
        </label>
      ))}
    </div>
  );
}

/** إضافة or خصم: the amount and the reason, which the customer also sees in حركة المحفظة [Derived]. */
function AdjustWallet({ customer, onClose }: { customer: CustomerAccount; onClose: () => void }) {
  const adjust = useAdjustWallet();
  const [kind, setKind] = useState<WalletKind>('add');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const input = { kind, amount: Number(amount), note };
  // A deduction over the balance is left to the server, which answers with the reason.
  const problem = amount.trim() ? adjustProblem(input, Number.POSITIVE_INFINITY) : 'amount';

  const save = async () => {
    try {
      await adjust.mutateAsync({ id: customer.id, ...input, note: note.trim() });
      onClose();
    } catch {
      // Shown under the fields.
    }
  };

  return (
    <Dialog title={`رصيد ${customer.name}`} onClose={onClose}>
      <p className="text-sm text-tw-ink-2">الرصيد الحالي: {formatMoney(customer.walletBalance)}</p>
      <KindChoice kind={kind} onChange={setKind} />
      <TextField label="المبلغ" type="number" inputMode="decimal" min={0.01} max={WALLET_ADJUST_MAX} step={0.01} value={amount} onChange={(e) => setAmount(e.target.value)} />
      <TextField label="السبب" maxLength={WALLET_NOTE_LIMIT} value={note} onChange={(e) => setNote(e.target.value)} />
      {adjust.isError ? <ErrorLine>{errorMessage(adjust.error)}</ErrorLine> : null}
      <DialogActions ready={problem === null} busy={adjust.isPending} onSave={() => void save()} onClose={onClose} />
    </Dialog>
  );
}
