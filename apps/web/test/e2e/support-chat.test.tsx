import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { ChatsPage } from '@/features/chat/screens/ChatsPage';
import { FaqPage } from '@/features/chat/screens/FaqPage';
import { insertStore } from '../utils/catalog';
import { pngFile } from '../utils/image';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/customers/chats' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let customer: number;
let store: number;

/** A customer's thread with their messages, as the app would leave it: unread by the team. */
async function insertChat(texts: string[], orderId: number | null = null): Promise<number> {
  const chat = await sql<ResultSetHeader>('INSERT INTO support_chats (customer_id, admin_unread, last_message_at) VALUES (?, ?, NOW())', [customer, texts.length]);
  for (const text of texts) {
    await sql("INSERT INTO support_messages (chat_id, sender, text, photos, order_id, created_at) VALUES (?, 'customer', ?, '[]', ?, NOW())", [chat.insertId, text, orderId]);
  }
  return chat.insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  customer = await insertUser('customer', '01554459196');
  await sql("UPDATE users SET first_name = 'منى', last_name = 'السيد' WHERE id = ?", [customer]);
  store = await insertStore({ name: 'بطاطس & دوريتوس' });
  await signInAs('01000000001');
});

describe('العملاء › المحادثات (L12 #15; real API)', () => {
  it('lists the waiting chat, opens it (read), answers, and closes it', async () => {
    const id = await insertChat(['السلام عليكم', 'فين طلبي؟']);
    renderWith(<ChatsPage />);
    const user = userEvent.setup();

    const item = await screen.findByRole('button', { name: 'منى السيد، 2 غير مقروءة' });
    expect(within(item).getByText('فين طلبي؟')).toBeInTheDocument();
    await user.click(item);

    const thread = await screen.findByRole('region', { name: 'محادثة منى السيد' });
    const messages = within(thread).getByRole('list', { name: 'الرسائل' });
    expect(within(messages).getAllByRole('listitem').map((li) => li.textContent)).toEqual([expect.stringContaining('السلام عليكم'), expect.stringContaining('فين طلبي؟')]);
    expect(within(thread).getByRole('link', { name: 'واتساب 01554459196' })).toHaveAttribute('href', 'https://wa.me/201554459196');
    await waitFor(async () => expect((await sql<{ n: number }[]>('SELECT admin_unread AS n FROM support_chats WHERE id = ?', [id]))[0]!.n).toBe(0));

    expect(within(thread).getByRole('button', { name: 'إرسال' })).toBeDisabled();
    await user.type(within(thread).getByLabelText('الرد'), 'طلبك في الطريق');
    await user.click(within(thread).getByRole('button', { name: 'إرسال' }));
    expect(await within(messages).findByText('طلبك في الطريق')).toBeInTheDocument();
    expect(within(thread).getByLabelText('الرد')).toHaveValue('');
    expect(await sql("SELECT text FROM support_messages WHERE sender = 'admin'")).toEqual([{ text: 'طلبك في الطريق' }]);

    await user.click(within(thread).getByRole('button', { name: 'إغلاق المحادثة' }));
    expect(await within(thread).findByRole('button', { name: 'إعادة فتح' })).toBeInTheDocument();
    expect(await sql('SELECT status FROM support_chats')).toEqual([{ status: 'closed' }]);
  });

  it("a store's chat goes by the store's name, marked متجر, with its partner's name and phone", async () => {
    const partner = await insertUser('partner', '01000000002');
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'حسن', store_id = ? WHERE id = ?", [store, partner]);
    customer = partner;
    await insertChat(['العميل مش بيرد']);
    renderWith(<ChatsPage />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'بطاطس & دوريتوس، متجر، 1 غير مقروءة' }));
    const thread = await screen.findByRole('region', { name: 'محادثة بطاطس & دوريتوس' });
    expect(within(thread).getByText('متجر')).toBeInTheDocument();
    expect(within(thread).getByText('كريم حسن')).toBeInTheDocument();
    expect(within(thread).getByRole('link', { name: 'واتساب 01000000002' })).toBeInTheDocument();
  });

  it('an attached order opens with its store, status and total', async () => {
    const order = await sql<ResultSetHeader>(
      `INSERT INTO orders (customer_id, store_id, request_id, status, mode, note, items_total, delivery_fee, total, payout_option, app_percent, app_share, store_gets, store_from_driver)
       VALUES (?, ?, UUID(), 'delivered', 'delivery', '', 170, 30, 200, 'app_share', 10, 17, 153, 153)`,
      [customer, store],
    );
    await insertChat(['الأكل وصل بارد'], order.insertId);
    renderWith(<ChatsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /^منى السيد/ }));
    await user.click(await screen.findByRole('button', { name: `طلب #${100000 + order.insertId}` }));

    const dialog = await screen.findByRole('dialog', { name: `الطلب #${100000 + order.insertId}` });
    expect(within(dialog).getByText('بطاطس & دوريتوس')).toBeInTheDocument();
    expect(within(dialog).getByText('تم التوصيل')).toBeInTheDocument();
    expect(within(dialog).getByText(/200/)).toBeInTheDocument();
  });

  it("B1: drivers' chats sit in their own tab with a waiting count; the team answers with a photo", async () => {
    await insertChat(['فين طلبي؟']);
    const driver = await insertUser('driver', '01000000003');
    await sql("UPDATE users SET first_name = 'كريم', last_name = 'حسن' WHERE id = ?", [driver]);
    customer = driver;
    const id = await insertChat(['العنوان مش واضح']);
    await sql("UPDATE support_chats SET party = 'driver' WHERE id = ?", [id]);
    renderWith(<ChatsPage />);
    const user = userEvent.setup();

    expect(await screen.findByRole('tab', { name: 'العملاء، 1 بانتظار الرد' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('button', { name: 'منى السيد، 1 غير مقروءة' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^كريم حسن/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'المناديب، 1 بانتظار الرد' }));
    await user.click(await screen.findByRole('button', { name: 'كريم حسن، مندوب، 1 غير مقروءة' }));
    const thread = await screen.findByRole('region', { name: 'محادثة كريم حسن' });
    await screen.findByRole('tab', { name: 'المناديب' });

    await user.upload(within(thread).getByLabelText('إرفاق صور'), [pngFile('a.png'), pngFile('b.png')]);
    expect(within(thread).getAllByRole('button', { name: /^إزالة الصورة/ })).toHaveLength(2);
    await user.click(within(thread).getByRole('button', { name: 'إزالة الصورة 2' }));
    await user.click(within(thread).getByRole('button', { name: 'إرسال' }));
    const messages = within(thread).getByRole('list', { name: 'الرسائل' });
    const shown = await within(messages).findByRole('button', { name: 'صورة 1' });
    await waitFor(async () => expect(await sql("SELECT JSON_LENGTH(photos) AS n FROM support_messages WHERE sender = 'admin'")).toEqual([{ n: 1 }]));
    expect(within(thread).queryByRole('button', { name: /^إزالة الصورة/ })).not.toBeInTheDocument();

    await user.click(shown);
    const viewer = await screen.findByRole('dialog', { name: 'صورة 1' });
    expect(within(viewer).getByRole('img')).toHaveAttribute('src', expect.stringContaining('/v1/files/requests/'));
  });

  it('closed chats sit under مغلقة', async () => {
    const id = await insertChat(['شكراً']);
    await sql("UPDATE support_chats SET status = 'closed' WHERE id = ?", [id]);
    renderWith(<ChatsPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('لا توجد محادثات مفتوحة')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'مغلقة' }));
    expect(await screen.findByRole('button', { name: /^منى السيد/ })).toBeInTheDocument();
  });
});

describe('الإعدادات › الأسئلة المتكررة (L12 #15; real API)', () => {
  it('adds, edits, hides, moves and deletes questions', async () => {
    renderWith(<FaqPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('لا توجد أسئلة بعد')).toBeInTheDocument();

    for (const [q, a] of [
      ['هل في رسوم خدمة؟', 'لأ.'],
      ['أدفع إزاي؟', 'كاش.'],
    ]) {
      await user.click(screen.getByRole('button', { name: 'إضافة سؤال' }));
      const dialog = await screen.findByRole('dialog', { name: 'إضافة سؤال' });
      expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
      await user.type(within(dialog).getByLabelText('السؤال'), q!);
      await user.type(within(dialog).getByLabelText('الإجابة'), a!);
      await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    }
    const rows = async () => (await screen.findAllByRole('listitem')).map((li) => li.getAttribute('aria-label'));
    await waitFor(async () => expect(await rows()).toEqual(['هل في رسوم خدمة؟', 'أدفع إزاي؟']));

    await user.click(screen.getByRole('button', { name: 'نقل «أدفع إزاي؟» لأعلى' }));
    await waitFor(async () => expect(await rows()).toEqual(['أدفع إزاي؟', 'هل في رسوم خدمة؟']));

    await user.click(screen.getByRole('button', { name: 'تعديل «أدفع إزاي؟»' }));
    const edit = await screen.findByRole('dialog', { name: 'تعديل السؤال' });
    await user.clear(within(edit).getByLabelText('الإجابة'));
    await user.type(within(edit).getByLabelText('الإجابة'), 'كاش أو من المحفظة.');
    await user.click(within(edit).getByRole('button', { name: 'حفظ' }));
    // The list reloads after the save: wait on the shown text itself, not a node the reload replaces.
    await waitFor(() => expect(screen.getByText('كاش أو من المحفظة.')).toBeInTheDocument());

    const fee = screen.getByRole('listitem', { name: 'هل في رسوم خدمة؟' });
    await user.click(within(fee).getByRole('switch', { name: 'ظاهر' }));
    await waitFor(async () => expect(await sql("SELECT active FROM faqs WHERE question = 'هل في رسوم خدمة؟'")).toEqual([{ active: 0 }]));

    await user.click(screen.getByRole('button', { name: 'حذف «أدفع إزاي؟»' }));
    await user.click(await screen.findByRole('button', { name: 'تأكيد' }));
    await waitFor(async () => expect(await rows()).toEqual(['هل في رسوم خدمة؟']));
    expect(await sql('SELECT question, answer FROM faqs')).toEqual([{ question: 'هل في رسوم خدمة؟', answer: 'لأ.' }]);
  });
});
