'use client';

import { type DriverAccount, isEgyptianMobile, normalizePhone, WEEK_DAYS, type WeekSchedule } from '@tawsela/shared';
import { Ban, Bike, CalendarClock, CircleCheck, IdCard, KeyRound, Play, Plus, ReceiptText, Trash2, Wallet } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { PasswordShown } from '@/components/PasswordShown';
import { DataTable } from '@/components/DataTable';
import { Button, ConfirmDialog, Dialog, DialogActions, EmptyState, ErrorLine, IconButton, LoadState, Pill, Switch, TextField } from '@/components/ui';
import {
  useCreateDriver,
  useDeleteDriver,
  useDrivers,
  useDriverSettings,
  useResetDriverPassword,
  useSetDriverDisabled,
  useSetDriverSchedule,
  useStartDriverShift,
} from '../api/drivers';
import { useCan } from '@/features/auth/permissions';
import { DriverDocumentsDialog } from '../components/DriverDocumentsDialog';
import { DriverFeeDialog, DriverMoneyDialog } from '../components/DriverMoneyDialogs';
import { isWeekReady, WeekEditor } from '../components/WeekEditor';

const fullName = (a: { firstName: string; lastName: string }) => `${a.firstName} ${a.lastName}`.trim();

const CAIRO_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** "10:45" in Cairo time, Latin digits (contract §7). */
export const cairoTime = (iso: string) => CAIRO_TIME.format(new Date(iso));

type Pending = { kind: 'reset' | 'disable' | 'enable' | 'start' | 'delete'; account: DriverAccount };

/** Where he stands now: blocked for skipping, working, or not. */
export function ShiftPill({ driver }: { driver: Pick<DriverAccount, 'onShift' | 'blockedUntil'> }) {
  if (driver.blockedUntil) return <Pill tone="danger">موقوف حتى {cairoTime(driver.blockedUntil)}</Pill>;
  return driver.onShift ? <Pill tone="ok">في الشفت</Pill> : <Pill tone="muted">خارج الشفت</Pill>;
}

/**
 * المندوبين (contract §11, §10): the delivery men's accounts in the orders-table look, their shift now,
 * whose week and fee they follow, and each one's الحساب (earnings, fines, speed points). "إضافة" makes an account and shows the password once (§2). [Open]
 * Tawsilty's page is not captured.
 */
export function DriversPage() {
  const [query, setQuery] = useState('');
  const drivers = useDrivers(query);
  const reset = useResetDriverPassword();
  const setDisabled = useSetDriverDisabled();
  const start = useStartDriverShift();
  const remove = useDeleteDriver();
  const [adding, setAdding] = useState(false);
  const [scheduling, setScheduling] = useState<DriverAccount | null>(null);
  const [money, setMoney] = useState<DriverAccount | null>(null);
  const [fees, setFees] = useState<DriverAccount | null>(null);
  const [documents, setDocuments] = useState<DriverAccount | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [password, setPassword] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string>();
  const can = useCan();

  const confirm = async () => {
    if (!pending) return;
    setActionError(undefined);
    try {
      const { kind, account } = pending;
      if (kind === 'reset') setPassword((await reset.mutateAsync(account.id)).password);
      else if (kind === 'start') await start.mutateAsync(account.id);
      else if (kind === 'delete') await remove.mutateAsync(account.id);
      else await setDisabled.mutateAsync({ id: account.id, disabled: kind === 'disable' });
    } catch (e) {
      setActionError(errorMessage(e));
    }
    setPending(null);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">المندوبين</h1>
        {can('drivers.create') ? (
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" aria-hidden />
            إضافة
          </Button>
        ) : null}
      </div>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="ابحث بالاسم أو رقم الهاتف"
        aria-label="ابحث بالاسم أو رقم الهاتف"
        className="h-11 w-full rounded-xl sm:max-w-sm bg-tw-input px-4 text-sm outline-none focus:ring-2 focus:ring-tw/40"
      />
      {actionError ? <ErrorLine>{actionError}</ErrorLine> : null}

      {drivers.isPending || drivers.isError ? (
        <LoadState error={drivers.isError ? errorMessage(drivers.error) : undefined} onRetry={() => void drivers.refetch()} />
      ) : drivers.data.length === 0 ? (
        <EmptyState icon={Bike} title="لا يوجد مندوبين" />
      ) : (
        <DataTable
          label="المندوبين"
          rows={drivers.data}
          rowKey={(d) => d.id}
          columns={[
            {
              key: 'name',
              label: 'الاسم',
              value: fullName,
              render: (d) => (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{fullName(d)}</span>
                  {can('drivers.documents.read') && d.documentsMissing > 0 ? <Pill tone="muted">مستندات ناقصة</Pill> : null}
                </span>
              ),
            },
            { key: 'phone', label: 'رقم الهاتف', value: (d) => d.phone, render: (d) => <span dir="ltr">{d.phone}</span> },
            { key: 'account', label: 'الحساب', value: (d) => (d.disabled ? 'موقوف' : 'نشط'), render: (d) => (d.disabled ? <Pill tone="danger">موقوف</Pill> : <Pill tone="ok">نشط</Pill>) },
            { key: 'shift', label: 'الشفت', value: (d) => (d.blockedUntil ? 2 : d.onShift ? 0 : 1), render: (d) => <ShiftPill driver={d} /> },
            {
              key: 'acceptance',
              label: 'نسبة القبول',
              value: (d) => d.acceptance.rate,
              // Accepted ÷ (accepted + skipped, ignored or given back) (owner, 2026-12-31).
              render: ({ acceptance: a }) =>
                a.rate === null ? (
                  '—'
                ) : (
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold">{a.rate}%</span> <span className="text-xs text-tw-ink-2">{`قبل ${a.accepted} ورفض ${a.refused}`}</span>
                  </span>
                ),
            },
            { key: 'week', label: 'النوبات', value: (d) => (d.schedule ? 'جدول خاص' : 'الجدول العام') },
            { key: 'fee', label: 'الرسوم', value: (d) => (d.fee ? 'رسوم خاصة' : 'رسوم العميل') },
            {
              key: 'actions',
              label: 'العمليات',
              render: (d) => (
                <div className="-my-1 flex items-center gap-1">
                  {can('drivers.update') ? (
                    <IconButton label={`نوبات ${fullName(d)}`} onClick={() => setScheduling(d)}>
                      <CalendarClock className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  <IconButton label={`حساب ${fullName(d)}`} onClick={() => setMoney(d)}>
                    <Wallet className="size-4" aria-hidden />
                  </IconButton>
                  {can('drivers.documents.read') ? (
                    <IconButton label={`مستندات ${fullName(d)}`} onClick={() => setDocuments(d)}>
                      <IdCard className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {can('drivers.update') ? (
                    <IconButton label={`رسوم ${fullName(d)}`} onClick={() => setFees(d)}>
                      <ReceiptText className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {can('drivers.update') && !d.onShift && !d.disabled ? (
                    <IconButton label={`بدء الشفت لـ ${fullName(d)}`} onClick={() => setPending({ kind: 'start', account: d })}>
                      <Play className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {can('drivers.update') ? (
                    <IconButton label="إعادة تعيين كلمة المرور" onClick={() => setPending({ kind: 'reset', account: d })}>
                      <KeyRound className="size-4" aria-hidden />
                    </IconButton>
                  ) : null}
                  {!can('drivers.disable') ? null : d.disabled ? (
                    <IconButton label="تفعيل الحساب" onClick={() => setPending({ kind: 'enable', account: d })}>
                      <CircleCheck className="size-4" aria-hidden />
                    </IconButton>
                  ) : (
                    <IconButton label="إيقاف الحساب" onClick={() => setPending({ kind: 'disable', account: d })}>
                      <Ban className="size-4" aria-hidden />
                    </IconButton>
                  )}
                  {can('drivers.delete') ? (
                    <IconButton label={`حذف حساب ${fullName(d)}`} onClick={() => setPending({ kind: 'delete', account: d })}>
                      <Trash2 className="size-4 text-tw-danger" aria-hidden />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      )}

      {adding ? (
        <AddDriver
          onClose={() => setAdding(false)}
          onCreated={(p) => {
            setAdding(false);
            setPassword(p);
          }}
        />
      ) : null}
      {scheduling ? <ScheduleDialog driver={scheduling} onClose={() => setScheduling(null)} /> : null}
      {money ? <DriverMoneyDialog driver={money} onClose={() => setMoney(null)} /> : null}
      {fees ? <DriverFeeDialog driver={fees} onClose={() => setFees(null)} /> : null}
      {documents ? <DriverDocumentsDialog driver={documents} canManage={can('drivers.documents.manage')} onClose={() => setDocuments(null)} /> : null}
      {pending ? (
        <ConfirmDialog
          title={TITLES[pending.kind]}
          message={MESSAGES[pending.kind](fullName(pending.account))}
          busy={reset.isPending || setDisabled.isPending || start.isPending || remove.isPending}
          onConfirm={() => void confirm()}
          onClose={() => setPending(null)}
        />
      ) : null}
      {password ? <PasswordShown password={password} onClose={() => setPassword(null)} /> : null}
    </div>
  );
}

const TITLES = { reset: 'إعادة تعيين كلمة المرور', disable: 'إيقاف الحساب', enable: 'تفعيل الحساب', start: 'بدء الشفت', delete: 'حذف الحساب' } as const;
const MESSAGES = {
  delete: (name: string) => `هيتمسح اسم ورقم وبريد ${name} وكلمة مروره، ويخرج من كل الأجهزة وتنتهي نوبته. طلباته القديمة بتفضل من غير اسمه. مينفعش ترجّعه.`,
  reset: (name: string) => `ستُنشأ كلمة مرور جديدة لـ ${name}، وتتوقف القديمة ويُسجَّل خروجه من كل الأجهزة.`,
  disable: (name: string) => `لن يستطيع ${name} الدخول، ويُسجَّل خروجه فوراً وتنتهي نوبته.`,
  enable: (name: string) => `سيستطيع ${name} الدخول مرة أخرى بكلمة مروره.`,
  start: (name: string) => `ستبدأ نوبة ${name} الآن، ويبدأ في استقبال الطلبات.`,
};

function AddDriver({ onClose, onCreated }: { onClose: () => void; onCreated: (password: string) => void }) {
  const create = useCreateDriver();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phone, setPhone] = useState('');
  const ready = firstName.trim() !== '' && isEgyptianMobile(normalizePhone(phone));
  return (
    <Dialog title="إضافة مندوب" onClose={onClose}>
      <TextField label="الاسم الأول" value={firstName} onChange={(e) => setFirstName(e.target.value)} autoFocus />
      <TextField label="اسم العائلة" value={lastName} onChange={(e) => setLastName(e.target.value)} />
      <TextField label="رقم الهاتف" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="01xxxxxxxxx" />
      <p className="text-xs text-tw-ink-2">تُنشأ كلمة المرور تلقائياً وتظهر مرة واحدة بعد الحفظ.</p>
      {create.isError ? <ErrorLine>{errorMessage(create.error)}</ErrorLine> : null}
      <DialogActions
        ready={ready}
        busy={create.isPending}
        onClose={onClose}
        onSave={() =>
          create.mutate(
            { firstName: firstName.trim(), lastName: lastName.trim(), phone: normalizePhone(phone) },
            { onSuccess: (res) => onCreated(res.password) },
          )
        }
      />
    </Dialog>
  );
}

/** His own week, or the global one (§15.1 #5: "The admin can give one delivery man his own schedule"). */
function ScheduleDialog({ driver, onClose }: { driver: DriverAccount; onClose: () => void }) {
  const settings = useDriverSettings();
  const save = useSetDriverSchedule();
  const [own, setOwn] = useState(driver.schedule !== null);
  const [week, setWeek] = useState<WeekSchedule | null>(driver.schedule);
  const shown = week ?? settings.data?.schedule ?? Array.from({ length: WEEK_DAYS }, () => null);
  return (
    <Dialog title={`نوبات ${fullName(driver)}`} onClose={onClose}>
      <Switch label="جدول خاص به" checked={own} onChange={setOwn} />
      {own ? (
        <WeekEditor week={shown} onChange={setWeek} />
      ) : (
        <p className="text-sm text-tw-ink-2">يتبع الجدول العام في نوبات العمل والقواعد.</p>
      )}
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}
      <DialogActions
        ready={!own || isWeekReady(shown)}
        busy={save.isPending}
        onClose={onClose}
        onSave={() => save.mutate({ id: driver.id, schedule: own ? shown : null }, { onSuccess: onClose })}
      />
    </Dialog>
  );
}
