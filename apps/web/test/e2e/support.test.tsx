import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { ComplaintsPage } from '@/features/support/screens/ComplaintsPage';
import { SupportPhonesPage } from '@/features/support/screens/SupportPhonesPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/customers/complaints' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let customer: number;
let store: number;

async function insertOrder(): Promise<number> {
  const res = await sql<ResultSetHeader>(
    `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
     VALUES (?, ?, UUID(), 'delivered', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
    [customer, store],
  );
  return res.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  customer = await insertUser('customer', '01554459196');
  store = await insertStore({ name: 'بطاطس & دوريتوس' });
  await signInAs('01000000001');
});

describe('الشكاوى والاقتراحات (contract §11; real API)', () => {
  it('lists complaints with the customer and the order; the admin marks one done', async () => {
    const order = await insertOrder();
    await sql("INSERT INTO tickets (customer_id, type, order_id, text) VALUES (?, 'complaint', ?, 'الأكل وصل بارد')", [customer, order]);
    await sql("INSERT INTO tickets (customer_id, type, text) VALUES (?, 'suggestion', 'ضيفوا الدفع بالفيزا')", [customer]);
    renderWith(<ComplaintsPage />);
    const user = userEvent.setup();

    const row = (await screen.findByText('الأكل وصل بارد')).closest('tr')!;
    expect(within(row).getByText('01554459196')).toBeInTheDocument();
    expect(within(row).getByText(`#${100000 + order}`)).toBeInTheDocument();
    expect(within(row).getByText('بطاطس & دوريتوس')).toBeInTheDocument();
    expect(within(row).getByText('جديدة')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'واتساب 01554459196' })).toHaveAttribute('href', 'https://wa.me/201554459196');
    expect(screen.queryByText('ضيفوا الدفع بالفيزا')).not.toBeInTheDocument();

    // B2: taken first ("استلام"), then closed; the row names who took it.
    expect(within(row).queryByRole('button', { name: 'تم الحل' })).not.toBeInTheDocument();
    await user.click(await within(row).findByRole('button', { name: 'استلام' }));
    expect(await within(row).findByText('قيد المعالجة')).toBeInTheDocument();
    // The customer and the admin who took it are both أحمد here.
    expect(within(row).getAllByText('أحمد')).toHaveLength(2);
    await user.click(within(row).getByRole('button', { name: 'تم الحل' }));
    expect(await within(row).findByText('تم الحل', { selector: 'span' })).toBeInTheDocument();
    const [saved] = await sql<{ status: string }[]>('SELECT status FROM tickets WHERE order_id = ?', [order]);
    expect(saved!.status).toBe('done');

    await user.click(screen.getByRole('tab', { name: 'الاقتراحات' }));
    expect(await screen.findByText('ضيفوا الدفع بالفيزا')).toBeInTheDocument();
    expect(screen.queryByText('الأكل وصل بارد')).not.toBeInTheDocument();
  });

  it("shows a complaint's problem items and photos (L4 #13)", async () => {
    const order = await insertOrder();
    await sql("INSERT INTO tickets (customer_id, type, order_id, text, items, photos) VALUES (?, 'complaint', ?, 'البطاطس ناقصة', ?, ?)", [
      customer,
      order,
      JSON.stringify(['1 × بطاطس']),
      JSON.stringify(['/uploads/requests/a.jpg', '/uploads/requests/b.jpg']),
    ]);
    renderWith(<ComplaintsPage />);
    const row = (await screen.findByText('البطاطس ناقصة')).closest('tr')!;
    expect(within(row).getByText('1 × بطاطس')).toBeInTheDocument();
    const photos = within(row).getAllByRole('link', { name: /^صورة الشكوى/ });
    // S8 a: private photos open through signed links, never their stored paths.
    expect(photos.map((a) => a.getAttribute('href'))).toEqual([
      expect.stringMatching(/\/v1\/files\/requests\/a\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/),
      expect.stringMatching(/\/v1\/files\/requests\/b\.jpg\?exp=\d+&sig=[0-9a-f]{64}$/),
    ]);
  });

  it('shows the ratings with their stars and reasons', async () => {
    const order = await insertOrder();
    await sql('INSERT INTO ratings (order_id, customer_id, store_id, stars, tags, text) VALUES (?, ?, ?, 1, ?, ?)', [
      order,
      customer,
      store,
      JSON.stringify(['missing_item', 'not_hot']),
      'ناقص البطاطس',
    ]);
    renderWith(<ComplaintsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'التقييمات' }));
    const row = (await screen.findByText('ناقص البطاطس')).closest('tr')!;
    expect(within(row).getByLabelText('1 من 5 نجوم')).toBeInTheDocument();
    expect(within(row).getByText('عنصر مفقود')).toBeInTheDocument();
    expect(within(row).getByText('الطعام غير ساخن')).toBeInTheDocument();
    expect(within(row).getByText('بطاطس & دوريتوس')).toBeInTheDocument();
  });

  it('shows the customers’ reports on a review, filters to the reported ones, and hides or shows it (store review S4)', async () => {
    const rated = async (text: string) => {
      const res = await sql<ResultSetHeader>("INSERT INTO ratings (order_id, customer_id, store_id, stars, tags, text) VALUES (?, ?, ?, 1, '[]', ?)", [await insertOrder(), customer, store, text]);
      return res.insertId;
    };
    const bad = await rated('كلام مسيء');
    await rated('ممتاز');
    const reporter = await insertUser('customer', '01100000001');
    await sql("INSERT INTO review_reports (rating_id, reporter_id, reason) VALUES (?, ?, 'abusive'), (?, ?, 'personal')", [bad, customer, bad, reporter]);
    renderWith(<ComplaintsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'التقييمات' }));

    const row = () => screen.getByText('كلام مسيء').closest('tr')!;
    await screen.findByText('كلام مسيء');
    expect(within(row()).getByText('2 بلاغ')).toBeInTheDocument();
    expect(within(row()).getByText('فيه شتيمة أو إساءة')).toBeInTheDocument();
    expect(within(row()).getByText('ظاهر')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'المُبلَّغ عنها بس' }));
    await waitFor(() => expect(screen.queryByText('ممتاز')).not.toBeInTheDocument());
    // While the filtered list loads, the table is gone for a moment.
    await screen.findByText('كلام مسيء');

    await user.click(within(row()).getByRole('button', { name: 'إخفاء' }));
    expect(await within(row()).findByText('مخفي')).toBeInTheDocument();
    const [saved] = await sql<{ hidden_at: Date | null }[]>('SELECT hidden_at FROM ratings WHERE id = ?', [bad]);
    expect(saved!.hidden_at).not.toBeNull();
    await user.click(within(row()).getByRole('button', { name: 'إظهار' }));
    expect(await within(row()).findByText('ظاهر')).toBeInTheDocument();

    // Gone meanwhile: the row says it failed.
    await sql('DELETE FROM ratings WHERE id = ?', [bad]);
    await user.click(within(row()).getByRole('button', { name: 'إخفاء' }));
    expect(await within(row()).findByRole('alert')).toBeInTheDocument();
  });

  it('the admin replies under a review ("رد وصّل"), changes the reply and removes it', async () => {
    const res = await sql<ResultSetHeader>("INSERT INTO ratings (order_id, customer_id, store_id, stars, tags, text) VALUES (?, ?, ?, 2, '[]', 'وصلت باردة')", [
      await insertOrder(),
      customer,
      store,
    ]);
    const reply = async () => (await sql<{ reply: string | null }[]>('SELECT reply FROM ratings WHERE id = ?', [res.insertId]))[0]!.reply;
    renderWith(<ComplaintsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('tab', { name: 'التقييمات' }));
    const row = () => screen.getByText('وصلت باردة').closest('tr')!;
    await screen.findByText('وصلت باردة');

    await user.click(within(row()).getByRole('button', { name: 'رد' }));
    const box = within(row()).getByRole('textbox', { name: 'رد وصّل' });
    await user.type(box, 'ش');
    expect(within(row()).getByRole('button', { name: 'انشر الرد' })).toBeDisabled();
    await user.type(box, 'كراً، هنعوضك');
    await user.click(within(row()).getByRole('button', { name: 'انشر الرد' }));
    // The list reloads after a save, and the table's rows are drawn again.
    await waitFor(() => expect(within(row()).getByText('شكراً، هنعوضك', { selector: 'p' })).toBeInTheDocument());
    expect(await reply()).toBe('شكراً، هنعوضك');

    await user.click(within(row()).getByRole('button', { name: 'عدّل الرد' }));
    const edit = within(row()).getByRole('textbox', { name: 'رد وصّل' });
    expect(edit).toHaveValue('شكراً، هنعوضك');
    await user.clear(edit);
    await user.type(edit, 'كلمنا على الدعم');
    await user.click(within(row()).getByRole('button', { name: 'انشر الرد' }));
    await waitFor(() => expect(within(row()).getByText('كلمنا على الدعم', { selector: 'p' })).toBeInTheDocument());

    await user.click(within(row()).getByRole('button', { name: 'امسح الرد' }));
    await waitFor(async () => expect(await reply()).toBeNull());
    await waitFor(() => expect(within(row()).getByRole('button', { name: 'رد' })).toBeInTheDocument());
  });

  it('says when there is nothing yet', async () => {
    renderWith(<ComplaintsPage />);
    expect(await screen.findByText('لا توجد شكاوى')).toBeInTheDocument();
  });
});

describe('أرقام التواصل (contract §8.14; real API)', () => {
  it('adds, edits and removes the numbers "تواصل معنا" shows', async () => {
    renderWith(<SupportPhonesPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة رقم' }));
    await user.type(screen.getByLabelText('الاسم 1'), 'هاتف 1');
    await user.type(screen.getByLabelText('الرقم 1'), '01021846434');
    await user.click(screen.getByRole('button', { name: 'إضافة رقم' }));
    expect(screen.getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(screen.getByLabelText('الاسم 2'), 'واتساب');
    await user.type(screen.getByLabelText('الرقم 2'), '01100000009');
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('تم حفظ التغييرات')).toBeInTheDocument();
    expect(await sql('SELECT label, phone FROM support_phones ORDER BY sort_order')).toEqual([
      { label: 'هاتف 1', phone: '01021846434' },
      { label: 'واتساب', phone: '01100000009' },
    ]);

    await user.click(screen.getByRole('button', { name: 'حذف الرقم 1' }));
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    await waitFor(async () => expect(await sql('SELECT label FROM support_phones')).toEqual([{ label: 'واتساب' }]));
  });
});
