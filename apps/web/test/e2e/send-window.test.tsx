import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CouponsPage } from '@/features/offers/screens/CouponsPage';
import { SendWindow } from '@/features/outreach/components/SendWindow';
import { CustomerReportsPage } from '@/features/reports/screens/CustomerReportsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/reports/customers' }));

const UTC = "CONVERT_TZ(?, '+00:00', @@session.time_zone)";
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let store: number;

async function oldOrder(customer: number) {
  await sql(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, created_at)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', 0, 20, 100, 'app_share', 10, 10, 0, 0, ${UTC})`,
    [customer, store, ago(45)],
  );
}

/** A customer with a phone registered who turned on "العروض والخصومات" (S8 c). */
async function reachable(phone: string, first: string) {
  const id = await insertUser('customer', phone, first);
  await sql('INSERT INTO push_tokens (user_id, token) VALUES (?, ?)', [id, `ExponentPushToken[${phone}]`]);
  await sql('UPDATE users SET offers_opt_in = 1 WHERE id = ?', [id]);
  return id;
}

async function coupon(code: string, over: Record<string, string | number | null> = {}) {
  const fields = { code, code_key: code.toLowerCase(), title: `عرض ${code}`, kind: 'amount', value: 10, min_order: 0, per_customer: 1, paid_by: 'app', audience: 'listed', ...over };
  const keys = Object.keys(fields);
  const res = await sql<ResultSetHeader>(`INSERT INTO coupons (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, Object.values(fields));
  return res.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
});

describe('the send window (D13; real API)', () => {
  it('sends to the picked rows of a customer report: who gets it, who is left out and why, then each their own notice', async () => {
    const mona = await reachable('01100000001', 'منى');
    // Subscribed to offers, but no phone registered: left out for "مالوش إشعارات".
    const sara = await insertUser('customer', '01100000002', 'سارة');
    await sql('UPDATE users SET offers_opt_in = 1 WHERE id = ?', [sara]);
    await oldOrder(mona);
    await oldOrder(sara);
    const code = await coupon('WELCOME20');
    renderWith(<CustomerReportsPage />);
    const user = userEvent.setup();

    const table = await screen.findByRole('table', { name: 'العملاء غير النشطين' });
    expect(await screen.findByRole('button', { name: 'إرسال إشعار للكل (2)' })).toBeInTheDocument();
    await user.click(within(table).getByRole('checkbox', { name: 'اختيار منى' }));
    await user.click(within(table).getByRole('checkbox', { name: 'اختيار سارة' }));
    await user.click(screen.getByRole('button', { name: 'إرسال إشعار للمختارين (2)' }));

    const dialog = screen.getByRole('dialog', { name: 'إرسال إشعار' });
    const next = within(dialog).getByRole('button', { name: 'التالي' });
    expect(next).toBeDisabled();
    await user.type(within(dialog).getByLabelText('العنوان'), 'وحشتنا');
    await user.type(within(dialog).getByLabelText('النص'), 'اطلب النهارده يا ');
    await user.click(within(dialog).getByRole('button', { name: 'إضافة {الاسم}' }));
    expect(within(dialog).getByLabelText('النص')).toHaveValue('اطلب النهارده يا {الاسم}');
    await user.selectOptions(within(dialog).getByLabelText('كوبون (اختياري)'), String(code));
    await user.click(next);

    expect(await within(dialog).findByText('هيوصل لـ 1 من 2')).toBeInTheDocument();
    expect(within(dialog).getByText('مالوش إشعارات: 1')).toBeInTheDocument();
    const left = within(dialog).getByRole('list', { name: 'اللي مش هيوصلهم' });
    expect(within(left).getByText(/سارة/)).toHaveTextContent('سارة 01100000002 — مالوش إشعارات');
    expect(within(dialog).getByText('اطلب النهارده يا منى كود الخصم: WELCOME20', { normalizer: (t) => t.replace(/\s+/g, ' ').trim() })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'إرسال' }));
    expect(await within(dialog).findByText('اتبعت لـ 1 عميل، واتربط بالكوبون 1', undefined, { timeout: 10_000 })).toBeInTheDocument();
    await expect.poll(async () => await sql('SELECT user_id, body FROM notifications')).toEqual([{ user_id: mona, body: 'اطلب النهارده يا منى\nكود الخصم: WELCOME20' }]);
    expect(await sql('SELECT user_id FROM coupon_customers WHERE coupon_id = ?', [code])).toEqual([{ user_id: mona }]);
    await user.click(within(dialog).getByRole('button', { name: 'تمام' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when the same send already went today, and will not send it', async () => {
    const mona = await reachable('01100000001', 'منى');
    const user = userEvent.setup();
    const compose = async () => {
      await user.type(screen.getByLabelText('العنوان'), 'عرض');
      await user.type(screen.getByLabelText('النص'), 'خصم');
      await user.click(screen.getByRole('button', { name: 'التالي' }));
      await screen.findByText(/هيوصل لـ/);
    };
    const first = renderWith(<SendWindow userIds={[mona]} onClose={() => undefined} />);
    await compose();
    await user.click(screen.getByRole('button', { name: 'إرسال' }));
    await screen.findByRole('status');
    first.unmount();

    renderWith(<SendWindow userIds={[mona]} onClose={() => undefined} />);
    await compose();
    expect(screen.getByText('الإشعار ده اتبعت للعملاء دول النهارده')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرسال' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'رجوع' }));
    expect(screen.getByLabelText('العنوان')).toHaveValue('عرض');
    expect(await sql('SELECT COUNT(*) AS n FROM outreach_sends')).toEqual([{ n: 1 }]);
  });

  it('sends to the customers it showed, even if the table changed after (review)', async () => {
    const mona = await reachable('01100000001', 'منى');
    const omar = await reachable('01100000002', 'عمر');
    const user = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = (ids: number[]) => (
      <QueryClientProvider client={client}>
        <SendWindow userIds={ids} onClose={() => undefined} />
      </QueryClientProvider>
    );
    const { rerender } = render(view([mona]));
    await user.type(screen.getByLabelText('العنوان'), 'عرض');
    await user.type(screen.getByLabelText('النص'), 'خصم');
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await screen.findByText('هيوصل لـ 1 من 1');
    rerender(view([omar]));
    await user.click(screen.getByRole('button', { name: 'إرسال' }));
    await screen.findByRole('status');
    expect(await sql('SELECT user_id FROM outreach_recipients')).toEqual([{ user_id: mona }]);
  });

  it('leaves out who already got one today, and asks once more for a large audience', async () => {
    const mona = await reachable('01100000001', 'منى');
    await sql("INSERT INTO outreach_sends (kind, title, body, recipients, skipped, dedupe_key, sent_by_id) VALUES ('message', 'x', 'y', 1, 0, 'k', 1)");
    await sql('INSERT INTO outreach_recipients (send_id, user_id) VALUES (1, ?)', [mona]);
    const { unmount } = renderWith(<SendWindow userIds={[mona]} onClose={() => undefined} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('العنوان'), 'عرض');
    await user.type(screen.getByLabelText('النص'), 'خصم');
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    expect(await screen.findByText('هيوصل لـ 0 من 1')).toBeInTheDocument();
    expect(screen.getByText('اتبعتله النهارده: 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إرسال' })).toBeDisabled();
    unmount();

    const first = (await sql<ResultSetHeader>(
      `INSERT INTO users (role, phone, first_name, last_name, password_hash, offers_opt_in) VALUES ${Array.from({ length: 501 }, (_, i) => `('customer', '0120${String(i).padStart(7, '0')}', 'ع', '', 'x', 1)`).join(',')}`,
    )).insertId;
    const ids = Array.from({ length: 501 }, (_, i) => first + i);
    await sql(`INSERT INTO push_tokens (user_id, token) VALUES ${ids.map((id) => `(${id}, 'ExponentPushToken[bulk-${id}]')`).join(',')}`);
    renderWith(<SendWindow userIds={ids} onClose={() => undefined} />);
    await user.type(screen.getByLabelText('العنوان'), 'عرض');
    await user.type(screen.getByLabelText('النص'), 'خصم');
    await user.click(screen.getByRole('button', { name: 'التالي' }));
    await screen.findByText('هيوصل لـ 501 من 501');
    await user.click(screen.getByRole('button', { name: 'إرسال' }));
    expect(screen.getByRole('alert')).toHaveTextContent('هيوصل لـ 501 عميل. متأكد؟');
    expect(await sql('SELECT COUNT(*) AS n FROM outreach_sends')).toEqual([{ n: 1 }]);
    await user.click(screen.getByRole('button', { name: 'تأكيد الإرسال' }));
    expect(await screen.findByText(/اتبعت لـ 501 عميل/, undefined, { timeout: 10_000 })).toBeInTheDocument();
  });

  it("reminds a coupon's linked customers who have not used it, and shows the last reminder beside it", async () => {
    const mona = await reachable('01100000001', 'منى');
    const code = await coupon('WELCOME20');
    await sql('INSERT INTO coupon_customers (coupon_id, user_id) VALUES (?, ?)', [code, mona]);
    renderWith(<CouponsPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'تذكير WELCOME20' }));
    const dialog = screen.getByRole('dialog', { name: 'تذكير WELCOME20' });
    expect(within(dialog).getByLabelText('العنوان')).toHaveValue('كود الخصم لسه مستنيك');
    expect(within(dialog).queryByLabelText('كوبون (اختياري)')).toBeNull();
    await user.clear(within(dialog).getByLabelText('العنوان'));
    await user.type(within(dialog).getByLabelText('العنوان'), 'متنساش');
    await user.click(within(dialog).getByRole('button', { name: 'التالي' }));
    expect(await within(dialog).findByText('هيوصل لـ 1 من 1')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'إرسال' }));
    expect(await within(dialog).findByText(/اتبعت لـ 1 عميل/, undefined, { timeout: 10_000 })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'تمام' }));

    // The last reminder's time and how many it reached, each in its own column.
    await screen.findByRole('columnheader', { name: 'آخر تذكير' });
    const row = screen.getByText('WELCOME20').closest('tr')!;
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    const cells = within(row).getAllByRole('cell');
    expect(cells[headers.indexOf('آخر تذكير')]).toHaveTextContent(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(cells[headers.indexOf('عملاء التذكير')]).toHaveTextContent(/^1$/);

    await user.click(within(row).getByRole('button', { name: 'تذكير WELCOME20' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'التالي' }));
    expect(await screen.findByText('الكوبون ده اتبعتله تذكير النهارده')).toBeInTheDocument();
  });
});
