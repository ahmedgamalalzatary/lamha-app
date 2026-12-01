import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { CouponFormPage } from '@/features/offers/screens/CouponFormPage';
import { CouponOrdersPage } from '@/features/offers/screens/CouponOrdersPage';
import { CouponsPage } from '@/features/offers/screens/CouponsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace }), usePathname: () => '/marketing/coupons' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

async function coupon(code: string, over: Record<string, string | number | null> = {}) {
  const fields = { code, code_key: code.toLowerCase(), title: `عرض ${code}`, kind: 'amount', value: 10, min_order: 0, per_customer: 1, paid_by: 'app', ...over };
  const keys = Object.keys(fields);
  const res = await sql<ResultSetHeader>(`INSERT INTO coupons (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, Object.values(fields));
  return res.insertId;
}

let store: number;

beforeEach(async () => {
  forgetSession();
  replace.mockClear();
  await resetDb();
  await insertUser('admin', '01000000001');
  store = await insertStore({ name: 'سارة سوشي' });
  await signInAs('01000000001');
});

describe('الكوبونات والقسائم (D12; real API)', () => {
  it('shows the summary cards, each status and warning, filters, copies a code and switches one off', async () => {
    await coupon('VIP', { audience: 'listed', kind: 'percent', value: 20 });
    await coupon('OFF', { active: 0, ends_at: '2030-01-01 00:00:00' });
    await coupon('OLD', { ends_at: '2020-01-01 00:00:00' });
    renderWith(<CouponsPage />);
    const user = userEvent.setup();

    const vip = (await screen.findByRole('cell', { name: /^VIP/ })).closest('tr')!;
    expect(card('كل الكوبونات')).toBe('3');
    expect(card('نشطة')).toBe('1');
    expect(card('متوقفة')).toBe('1');
    expect(card('منتهية أو مستنفدة')).toBe('1');
    expect(within(vip).getByText('نشط')).toBeInTheDocument();
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(within(vip).getAllByRole('cell')[headers.indexOf('الجمهور')]).toHaveTextContent(/^عملاء محددين$/);
    expect(within(vip).getAllByRole('cell')[headers.indexOf('العملاء المربوطين')]).toHaveTextContent(/^0$/);
    expect(within(vip).getByRole('img', { name: 'ناقص: من غير تاريخ انتهاء، نسبة من غير حد أقصى للخصم، لعملاء محددين ومفيش عملاء مربوطين' })).toBeInTheDocument();
    expect(within(vip).getByRole('link', { name: 'تعديل VIP' })).toHaveAttribute('href', expect.stringMatching(/^\/marketing\/coupons\/\d+$/));
    expect(within(vip).getByRole('link', { name: 'طلبات VIP' })).toHaveAttribute('href', expect.stringMatching(/^\/marketing\/coupons\/\d+\/orders$/));

    await user.click(within(vip).getByRole('button', { name: 'نسخ VIP' }));
    expect(await navigator.clipboard.readText()).toBe('VIP');
    expect(within(vip).getByText('اتنسخ')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('الحالة'), 'منتهي');
    expect(screen.queryByRole('cell', { name: /^VIP/ })).toBeNull();
    expect(screen.getByRole('cell', { name: /^OLD/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('الحالة'), 'كل الحالات');
    await user.type(screen.getByLabelText('بحث بالكود أو الاسم'), 'vip');
    expect(screen.getAllByRole('row')).toHaveLength(2);

    await user.click(within(screen.getByRole('cell', { name: /^VIP/ }).closest('tr')!).getByRole('switch', { name: 'تفعيل VIP' }));
    await vi.waitFor(async () => expect(await sql("SELECT active FROM coupons WHERE code = 'VIP'")).toEqual([{ active: 0 }]));
  });

  it('adds a code for listed customers from pasted numbers, with the side summary; unknown numbers are listed', async () => {
    await insertUser('customer', '01554459196', 'أحمد');
    renderWith(<CouponFormPage />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('الكود'), 'VIP20');
    await user.type(screen.getByLabelText('الاسم'), 'عملاء مميزين');
    await screen.findByRole('option', { name: 'سارة سوشي' });
    await user.selectOptions(screen.getByLabelText('المتجر'), 'سارة سوشي');
    await user.selectOptions(screen.getByLabelText('نوع الخصم'), 'نسبة مئوية');
    await user.type(screen.getByLabelText('قيمة الخصم (%)'), '20');
    await user.type(screen.getByLabelText('أقصى خصم (ج.م)'), '50');
    await user.type(screen.getByLabelText('صالح حتى'), '2030-11-30');
    await user.selectOptions(screen.getByLabelText('مين يقدر يستخدمه'), 'عملاء محددين');
    await user.type(screen.getByLabelText('أرقام العملاء'), '+20 155 445 9196{enter}01222222222');

    const summary = screen.getByRole('complementary', { name: 'ملخص الكوبون' });
    expect(within(summary).getByText('خصم 20٪ بحد أقصى 50 ج.م')).toBeInTheDocument();
    expect(within(summary).getByText('في سارة سوشي بس')).toBeInTheDocument();
    expect(within(summary).getByText('2 رقم في الخانة')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('اتربط 1 عميل.')).toBeInTheDocument();
    expect(screen.getByText('أرقام مالهاش حساب: 01222222222')).toBeInTheDocument();
    const [saved] = await sql<{ id: number; audience: string; store_id: number; max_discount: string }[]>('SELECT id, audience, store_id, max_discount FROM coupons');
    expect(saved).toMatchObject({ audience: 'listed', store_id: store, max_discount: '50.00' });
    expect(await sql('SELECT COUNT(*) AS n FROM coupon_customers')).toEqual([{ n: 1 }]);
    expect(replace).toHaveBeenCalledWith(`/marketing/coupons/${saved!.id}`);
  });

  it('will not save a limit that is not a number, and leaves pasted numbers out once the audience changes (review)', async () => {
    await insertUser('customer', '01554459196', 'أحمد');
    renderWith(<CouponFormPage />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('الكود'), 'SAVE');
    await user.type(screen.getByLabelText('الاسم'), 'وفّر');
    await user.type(screen.getByLabelText('قيمة الخصم (ج.م)'), '10');
    await user.type(screen.getByLabelText('الحد الإجمالي للاستخدام'), 'abc');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.clear(screen.getByLabelText('الحد الإجمالي للاستخدام'));
    await user.type(screen.getByLabelText('الحد الإجمالي للاستخدام'), '100');
    // A bad cap typed on a percentage stops counting once the field is gone (review).
    await user.selectOptions(screen.getByLabelText('نوع الخصم'), 'نسبة مئوية');
    await user.type(screen.getByLabelText('أقصى خصم (ج.م)'), 'abc');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('نوع الخصم'), 'مبلغ ثابت');
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeEnabled();

    await user.selectOptions(screen.getByLabelText('مين يقدر يستخدمه'), 'عملاء محددين');
    await user.type(screen.getByLabelText('أرقام العملاء'), '01554459196');
    await user.selectOptions(screen.getByLabelText('مين يقدر يستخدمه'), 'كل العملاء');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    expect(await sql('SELECT audience, total_limit FROM coupons')).toEqual([{ audience: 'all', total_limit: 100 }]);
    expect(await sql('SELECT COUNT(*) AS n FROM coupon_customers')).toEqual([{ n: 0 }]);
  });

  it('edits a code: its linked customers, removing one; a code in use says so', async () => {
    await coupon('WELCOME');
    const id = await coupon('VIP', { audience: 'listed', ends_at: '2030-01-01 00:00:00' });
    const ahmed = await insertUser('customer', '01554459196', 'أحمد');
    await sql('INSERT INTO coupon_customers (coupon_id, user_id) VALUES (?, ?)', [id, ahmed]);
    renderWith(<CouponFormPage couponId={id} />);
    const user = userEvent.setup();

    const linked = await screen.findByRole('table', { name: 'العملاء المربوطين' });
    const row = within(linked).getByRole('cell', { name: 'أحمد' }).closest('tr')!;
    expect(within(row).getByRole('img', { name: 'لا يوصله إشعارات' })).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'شيل أحمد' }));
    await vi.waitFor(async () => expect(await sql('SELECT COUNT(*) AS n FROM coupon_customers')).toEqual([{ n: 0 }]));

    await user.clear(screen.getByLabelText('الكود'));
    await user.type(screen.getByLabelText('الكود'), 'welcome');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('هذا الكود مستخدم في كوبون آخر')).toBeInTheDocument();
  });

  it('طلبات الكوبون: its orders, the uses and the discount', async () => {
    const id = await coupon('SAVE10');
    const customer = await insertUser('customer', '01554459196', 'أحمد');
    const res = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver, coupon_id, coupon_code, coupon_discount)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', 100, 20, 110, 'app_share', 10, 10, 0, 0, ?, 'SAVE10', 10)`,
      [customer, store, id],
    );
    renderWith(<CouponOrdersPage couponId={id} />);

    const table = await screen.findByRole('table', { name: 'طلبات الكوبون' });
    const row = within(table).getByRole('cell', { name: String(100000 + res.insertId) }).closest('tr')!;
    expect(within(row).getByText('أحمد')).toBeInTheDocument();
    expect(within(row).getByText('تم التوصيل')).toBeInTheDocument();
    expect(card('مرات الاستخدام')).toBe('1');
    expect(card('إجمالي الخصم')).toBe('10.00 ج.م');
    expect(screen.getByRole('heading', { name: 'طلبات الكوبون SAVE10' })).toBeInTheDocument();
  });
});
