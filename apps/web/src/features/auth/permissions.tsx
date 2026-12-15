'use client';

import { allows, type PermissionHolder, type PermissionKey } from '@tawsela/shared';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useMe } from '@/features/account/api/account';
import { ADMIN_NAV, canOpen, firstAllowed } from '@/features/nav/admin-nav';

/** A1: the signed-in admin's permissions, from /me (null while it loads). */
export function usePermissions(): PermissionHolder | null {
  const me = useMe();
  if (!me.data) return null;
  return { owner: !!me.data.isOwner, keys: me.data.permissions ?? [] };
}

/** A1: whether the signed-in admin may do this (any one of the keys). False while /me loads. */
export function useCan(): (...anyOf: PermissionKey[]) => boolean {
  const holder = usePermissions();
  return (...anyOf) => !!holder && allows(holder, anyOf);
}

/**
 * A1: the admin page only for an account that may open it. On الرئيسية without its key, the account
 * goes to the first page it may open; anywhere else it sees why the page is empty.
 */
export function PermissionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const me = useMe();
  const holder = usePermissions();
  const allowed = holder ? canOpen(pathname, holder) : false;
  const elsewhere = holder && !allowed && pathname === '/' ? firstAllowed(ADMIN_NAV, holder) : null;
  useEffect(() => {
    if (elsewhere) router.replace(elsewhere);
  }, [elsewhere, router]);

  if (me.isError) return <p className="font-medium text-tw-danger">تعذر تحميل بيانات الحساب، حدّث الصفحة</p>;
  if (!holder || elsewhere) return <div className="h-48 animate-pulse rounded-xl bg-tw-surface" />;
  if (!allowed) {
    return (
      <div className="flex flex-col items-center gap-2 py-24 text-center">
        <p className="text-lg font-bold">ليس لديك صلاحية لهذه الصفحة</p>
        <p className="text-sm text-tw-ink-2">اطلبها من مسؤول لديه صلاحية تعديل الصلاحيات.</p>
      </div>
    );
  }
  return children;
}
