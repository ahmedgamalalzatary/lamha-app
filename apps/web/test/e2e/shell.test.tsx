import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { AreaShell } from '@/features/shell/components/AreaShell';
import { cookieJar } from '../utils/cookies';
import { cookieRenews, insertUser, resetDb, setPermissions, signInAs, sql } from '../utils/db';

const replace = vi.fn();
let pathname = '/';
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), usePathname: () => pathname }));

/** The shell as the app's providers hold it: /me (the admin's permissions, A1) goes through React Query. */
const renderShell = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(async () => {
  replace.mockClear();
  forgetSession();
  await resetDb();
});

describe('the area shell (sidebar + role gate; real API)', () => {
  it('shows the admin sidebar and the page to an admin', async () => {
    await insertUser('admin', '01000000001', 'أحمد', 'محمود');
    await signInAs('01000000001');
    pathname = '/orders';
    renderShell(<AreaShell area="admin">صفحة الطلبات</AreaShell>);
    expect(await screen.findByText('صفحة الطلبات')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toHaveTextContent('حسابات الإدارة');
    expect(screen.getByText('أحمد محمود')).toBeInTheDocument();
  });

  it('shows a partner its own sidebar, without the admin pages', async () => {
    await insertUser('partner', '01000000002');
    await signInAs('01000000002');
    pathname = '/partner/orders';
    renderShell(<AreaShell area="partner">طلبات المطعم</AreaShell>);
    expect(await screen.findByText('طلبات المطعم')).toBeInTheDocument();
    expect(screen.getByRole('navigation')).toHaveTextContent('المتجر');
    expect(screen.getByRole('navigation')).not.toHaveTextContent('حسابات الإدارة');
  });

  it('opens the sidebar from the menu button on a phone, and closes it with ✕, Escape or a page link', async () => {
    const user = userEvent.setup();
    await insertUser('admin', '01000000001');
    await signInAs('01000000001');
    pathname = '/';
    renderShell(<AreaShell area="admin">الرئيسية هنا</AreaShell>);
    const open = await screen.findByRole('button', { name: 'فتح القائمة' });
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await user.click(open);
    expect(open).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getByRole('button', { name: 'إغلاق القائمة' }));
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await user.click(open);
    await user.keyboard('{Escape}');
    expect(open).toHaveAttribute('aria-expanded', 'false');

    await user.click(open);
    await user.click(screen.getByRole('link', { name: 'حسابات الإدارة' }));
    expect(open).toHaveAttribute('aria-expanded', 'false');
  });

  it('never shows an admin page to a partner: it is sent to its own area', async () => {
    await insertUser('partner', '01000000002');
    await signInAs('01000000002');
    renderShell(<AreaShell area="admin">سري</AreaShell>);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/partner/orders'));
    expect(screen.queryByText('سري')).toBeNull();
  });

  it('sends a signed-out visitor to sign-in', async () => {
    renderShell(<AreaShell area="admin">سري</AreaShell>);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(screen.queryByText('سري')).toBeNull();
  });

  it('signs out from the sidebar: the session ends on the server and the page goes', async () => {
    await insertUser('admin', '01000000001');
    await signInAs('01000000001');
    const cookie = cookieJar.get('tawsela_rt');
    pathname = '/';
    renderShell(<AreaShell area="admin">الرئيسية هنا</AreaShell>);
    await userEvent.click(await screen.findByRole('button', { name: 'تسجيل الخروج' }));
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/sign-in'));
    expect(screen.queryByText('الرئيسية هنا')).toBeNull();
    await vi.waitFor(() => expect(cookieJar.get('tawsela_rt')).toBeUndefined());
    expect(await cookieRenews(cookie)).toBe(false);
  });
});

describe('staff permissions (A1; real API)', () => {
  async function staffWith(keys: string[]) {
    const id = await insertUser('admin', '01000000005', 'منى');
    await setPermissions(id, keys);
    await signInAs('01000000005');
  }

  it('shows a staff account only the pages it may open', async () => {
    await staffWith(['orders.read', 'wallets.read']);
    pathname = '/orders';
    renderShell(<AreaShell area="admin">صفحة الطلبات</AreaShell>);
    expect(await screen.findByText('صفحة الطلبات')).toBeInTheDocument();
    const nav = screen.getByRole('navigation');
    expect(nav).toHaveTextContent('المحافظ');
    expect(nav).not.toHaveTextContent('حسابات الإدارة');
    expect(nav).not.toHaveTextContent('الموردين');
  });

  it('says why a page it may not open is empty', async () => {
    await staffWith(['orders.read']);
    pathname = '/settings/admins';
    renderShell(<AreaShell area="admin">سري</AreaShell>);
    expect(await screen.findByText('ليس لديك صلاحية لهذه الصفحة')).toBeInTheDocument();
    expect(screen.queryByText('سري')).toBeNull();
  });

  it('sends a staff account without الرئيسية to its first page', async () => {
    await staffWith(['reports.speed', 'orders.read']);
    pathname = '/';
    renderShell(<AreaShell area="admin">الرئيسية هنا</AreaShell>);
    await vi.waitFor(() => expect(replace).toHaveBeenCalledWith('/orders'));
  });

  it('the owner sees everything, with no keys stored', async () => {
    const id = await insertUser('admin', '01000000006', 'المالك');
    await setPermissions(id, []);
    await sql('UPDATE users SET is_owner = true WHERE id = ?', [id]);
    await signInAs('01000000006');
    pathname = '/settings/admins';
    renderShell(<AreaShell area="admin">حسابات الإدارة هنا</AreaShell>);
    expect(await screen.findByText('حسابات الإدارة هنا')).toBeInTheDocument();
  });
});
