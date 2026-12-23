'use client';

import { Menu } from 'lucide-react';
import Image from 'next/image';
import { type ReactNode, useEffect, useState } from 'react';
import { AdminAlertsLive, AlertBell } from '@/features/alerts/components/AlertBell';
import { AreaGate } from '@/features/auth/components/AreaGate';
import { PermissionGate, usePermissions } from '@/features/auth/permissions';
import { ADMIN_NAV, navFor, PARTNER_NAV } from '@/features/nav/admin-nav';
import { Sidebar } from '@/features/nav/components/Sidebar';
import { PartnerOrderAlerts } from '@/features/partner/components/PartnerOrderAlerts';

/**
 * One area of the dashboard: its sidebar on the right and the page, for its own role only. On a
 * phone or a small tablet the sidebar is a drawer, opened from the ≡ in the top bar. In the admin
 * area the sidebar and the page follow the account's permissions (A1).
 */
export function AreaShell({ area, children }: { area: 'admin' | 'partner'; children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  return (
    <AreaGate area={area}>
      <div className="flex min-h-screen w-full min-w-0 flex-col lg:flex-row">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-tw-line bg-tw-side px-4 py-2.5 lg:hidden">
          <Image src="/mark.png" alt="وصّل" width={32} height={32} />
          <div className="flex items-center gap-1">
            {area === 'admin' ? <AlertBell /> : null}
            <button
              type="button"
              aria-label="فتح القائمة"
              aria-expanded={menuOpen}
              aria-controls="area-sidebar"
              onClick={() => setMenuOpen(true)}
              className="grid size-10 place-items-center rounded-lg text-tw-ink hover:bg-tw-input"
            >
              <Menu className="size-6" aria-hidden />
            </button>
          </div>
        </header>
        {menuOpen ? <div className="fixed inset-0 z-40 bg-black/40 lg:hidden" aria-hidden onClick={() => setMenuOpen(false)} /> : null}
        {area === 'admin' ? <AdminSidebar open={menuOpen} onClose={() => setMenuOpen(false)} /> : <Sidebar nav={PARTNER_NAV} open={menuOpen} onClose={() => setMenuOpen(false)} />}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">{area === 'admin' ? <PermissionGate>{children}</PermissionGate> : children}</main>
        {area === 'admin' ? <AdminAlertsLive /> : <PartnerOrderAlerts />}
      </div>
    </AreaGate>
  );
}

/** The admin sidebar with only the pages the account may open (A1); empty until /me arrives. */
function AdminSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const holder = usePermissions();
  return <Sidebar nav={holder ? navFor(ADMIN_NAV, holder) : []} open={open} onClose={onClose} top={<AlertBell />} />;
}
