'use client';

import { normalizePermissions, PERMISSION_GROUPS, type PermissionKey, type StaffAccount } from '@tawsela/shared';
import { ArrowRight, Check } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { errorMessage } from '@/core/api/error-message';
import { Button, ErrorLine, LoadState } from '@/components/ui';
import { useCan } from '@/features/auth/permissions';
import { useAdminPermissions, useAdmins, useSetAdminPermissions } from '../api/admins';

const fullName = (a: StaffAccount) => `${a.firstName} ${a.lastName}`.trim();

/** The keys nothing else ticked needs: what the admin chose, the rest follows from them. */
const chosenOf = (keys: readonly PermissionKey[]): Set<PermissionKey> =>
  new Set(keys.filter((key) => !normalizePermissions(keys.filter((k) => k !== key)).includes(key)));

/**
 * الإعدادات › حسابات الإدارة › الصلاحيات (A1, item 19; like capellastore): one staff account's
 * permissions in the sidebar's sections, "تحديد الكل" per section. What a ticked key needs is ticked
 * with it and locked. The owner account has everything and is not edited here.
 */
export function AdminPermissionsPage({ id }: { id: number }) {
  const can = useCan();
  const admins = useAdmins();
  const account = admins.data?.find((a) => a.id === id);
  const stored = useAdminPermissions(id);

  if (!can('staff.permissions')) return <p className="font-medium text-tw-danger">ليس لديك صلاحية تعديل الصلاحيات</p>;
  if (admins.isError || stored.isError) return <LoadState error={errorMessage(admins.error ?? stored.error)} onRetry={() => void Promise.all([admins.refetch(), stored.refetch()])} />;
  if (!account || !stored.data) return <div className="h-48 animate-pulse rounded-xl bg-tw-surface" />;
  return <PermissionsEditor account={account} stored={stored.data.keys} />;
}

function PermissionsEditor({ account, stored }: { account: StaffAccount; stored: PermissionKey[] }) {
  const save = useSetAdminPermissions(account.id);
  const [chosen, setChosen] = useState<Set<PermissionKey>>(() => chosenOf(stored));
  const [saved, setSaved] = useState(false);

  const ticked = useMemo(() => new Set(normalizePermissions([...chosen])), [chosen]);

  const change = (keys: PermissionKey[], on: boolean) => {
    setSaved(false);
    setChosen((prev) => {
      const next = new Set(prev);
      for (const key of keys) {
        if (on) next.add(key);
        else next.delete(key);
      }
      return next;
    });
  };

  const back = (
    <Link href="/settings/admins" className="inline-flex items-center gap-1 text-sm font-semibold text-tw-700">
      <ArrowRight className="size-4" aria-hidden />
      حسابات الإدارة
    </Link>
  );

  if (account.owner) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-2xl font-bold">صلاحيات {fullName(account)}</h1>
        <p className="text-tw-ink-2">هذا حساب المالك: له كل الصلاحيات دائماً، ولا يتغير من هنا.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">صلاحيات {fullName(account)}</h1>
        <div className="flex items-center gap-3">
          {saved ? (
            <span className="inline-flex items-center gap-1 text-sm font-semibold text-tw-ok">
              <Check className="size-4" aria-hidden />
              تم الحفظ
            </span>
          ) : null}
          <Button loading={save.isPending} onClick={() => save.mutate([...ticked], { onSuccess: () => setSaved(true) })}>
            حفظ
          </Button>
        </div>
      </div>
      <p className="text-sm text-tw-ink-2">ما تحتاجه الصلاحية يُحدَّد معها ولا يُلغى إلا بإلغائها. التغيير يسري فوراً بدون تسجيل خروج.</p>
      {save.isError ? <ErrorLine>{errorMessage(save.error)}</ErrorLine> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        {PERMISSION_GROUPS.map((group) => {
          const keys = group.items.map((i) => i.key as PermissionKey);
          const all = keys.every((k) => ticked.has(k));
          return (
            <section key={group.label} aria-label={group.label} className="flex flex-col gap-3 rounded-xl border border-tw-line p-4">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-bold">{group.label}</h2>
                <label className="flex items-center gap-2 text-sm font-semibold text-tw-700">
                  <input type="checkbox" checked={all} onChange={() => change(keys, !all)} className="size-4 accent-tw" />
                  تحديد الكل
                </label>
              </div>
              <ul className="flex flex-col gap-2">
                {group.items.map((item) => {
                  const key = item.key as PermissionKey;
                  const needed = ticked.has(key) && !chosen.has(key);
                  return (
                    <li key={key}>
                      <label className={`flex items-start gap-2 text-sm ${needed ? 'text-tw-ink-2' : ''}`}>
                        <input
                          type="checkbox"
                          checked={ticked.has(key)}
                          disabled={needed}
                          onChange={() => change([key], !chosen.has(key))}
                          className="mt-0.5 size-4 accent-tw"
                        />
                        <span>
                          {item.label}
                          {needed ? <span className="ms-1 text-xs">(مطلوبة لصلاحية أخرى)</span> : null}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** /settings/admins/[id]: the account's الصلاحيات. */
export function AdminPermissionsRoute() {
  const { id } = useParams<{ id: string }>();
  return <AdminPermissionsPage id={Number(id)} />;
}
