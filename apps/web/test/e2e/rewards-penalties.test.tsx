import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultSetHeader } from 'mysql2/promise';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { RecordsPage } from '@/features/regulations/screens/RecordsPage';
import { RegulationsPage } from '@/features/regulations/screens/RegulationsPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/rewards-penalties' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

/** The value of the card named `label`. */
const card = (label: string) => screen.getByText(label, { selector: 'dt' }).parentElement!.querySelector('dd')!.textContent;

let karim: number;
let koshary: number;

async function regulation(name: string, kind: 'reward' | 'penalty', audience: 'driver' | 'store', amount: number, active = true): Promise<number> {
  return (await sql<ResultSetHeader>('INSERT INTO regulations (name, kind, audience, amount, active) VALUES (?, ?, ?, ?, ?)', [name, kind, audience, amount, active])).insertId;
}

async function record(regulationId: number, kind: string, audience: string, who: number, amount: number, reason: string, notes: string | null = null): Promise<number> {
  return (
    await sql<ResultSetHeader>(
      'INSERT INTO reward_records (regulation_id, kind, audience, driver_id, store_id, amount, reason, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [regulationId, kind, audience, audience === 'driver' ? who : null, audience === 'store' ? who : null, amount, reason, notes],
    )
  ).insertId;
}

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  karim = await insertUser('driver', '01011111111', 'كريم', 'سعيد');
  koshary = await insertStore({ name: 'كشري الحادقة' });
  await signInAs('01000000001');
});

describe('المكافآت والمخالفات › اللوائح (D5; real API)', () => {
  it('shows the cards and each regulation, adds one, and suspends one', async () => {
    const late = await regulation('تأخير', 'penalty', 'driver', 20);
    await regulation('قديمة', 'reward', 'store', 0, false);
    await record(late, 'penalty', 'driver', karim, 20, 'اتأخر');
    renderWith(<RegulationsPage />);
    const user = userEvent.setup();

    const table = await screen.findByRole('table');
    expect(card('مخالفات فعالة')).toBe('1');
    expect(card('موقوفة')).toBe('1');
    expect(card('لم تُستخدم')).toBe('1');
    expect(card('الأكثر استخداماً')).toBe('تأخير');
    const row = within(table).getByRole('cell', { name: 'تأخير' }).closest('tr')!;
    expect(within(row).getByText('مخالفة')).toBeInTheDocument();
    expect(within(row).getByText('20.00 ج.م')).toBeInTheDocument();
    expect(within(row).getByText('فعالة')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'إضافة لائحة' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة لائحة' });
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('اسم اللائحة'), 'أسرع مندوب');
    await user.selectOptions(within(dialog).getByLabelText('النوع'), 'reward');
    await user.type(within(dialog).getByLabelText('المبلغ الافتراضي (ج.م، اختياري)'), '30');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(table).findByRole('cell', { name: 'أسرع مندوب' })).toBeInTheDocument();
    expect(await sql('SELECT name, kind, audience, amount, active FROM regulations WHERE name = ?', ['أسرع مندوب'])).toEqual([
      { name: 'أسرع مندوب', kind: 'reward', audience: 'driver', amount: '30.00', active: 1 },
    ]);

    // A used one keeps its kind and who it is for.
    await user.click(within(row).getByRole('button', { name: 'تعديل تأخير' }));
    const edit = screen.getByRole('dialog', { name: 'تعديل تأخير' });
    expect(within(edit).queryByLabelText('النوع')).toBeNull();
    expect(within(edit).getByText(/مستخدمة 1 مرة/)).toBeInTheDocument();
    await user.click(within(edit).getByRole('button', { name: 'إلغاء' }));

    await user.click(within(row).getByRole('button', { name: 'إيقاف تأخير' }));
    expect(await within(row).findByText('موقوفة')).toBeInTheDocument();
    expect(await sql('SELECT active FROM regulations WHERE id = ?', [late])).toEqual([{ active: 0 }]);
  });
});

describe('المكافآت والمخالفات (D5; real API)', () => {
  it('adds a penalty on a courier from his regulation, then shows, edits and deletes it', async () => {
    await regulation('تأخير', 'penalty', 'driver', 20);
    await regulation('موقوفة', 'penalty', 'driver', 5, false);
    await regulation('تأخير التجهيز', 'penalty', 'store', 50);
    const ticket = (await sql<ResultSetHeader>("INSERT INTO tickets (customer_id, type, text) VALUES (?, 'complaint', 'x')", [karim])).insertId;
    renderWith(<RecordsPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('مفيش بيانات في الفترة دي')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'إضافة مكافأة أو مخالفة' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة مكافأة أو مخالفة' });
    const regulations = within(dialog).getByLabelText('اللائحة');
    // A suspended regulation and a supplier's are not offered for a courier.
    await vi.waitFor(() => expect(within(regulations).getAllByRole('option').map((o) => o.textContent)).toEqual(['اختار', 'تأخير (مخالفة)']));
    await vi.waitFor(() => expect(within(within(dialog).getByLabelText('المندوب')).getAllByRole('option')).toHaveLength(2));
    await user.selectOptions(within(dialog).getByLabelText('المندوب'), String(karim));
    await user.selectOptions(regulations, within(regulations).getByRole('option', { name: 'تأخير (مخالفة)' }));
    expect(within(dialog).getByLabelText('المبلغ (ج.م)')).toHaveValue(20);
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.type(within(dialog).getByLabelText('السبب'), 'اتأخر 40 دقيقة');
    await user.type(within(dialog).getByLabelText('رقم الشكوى (اختياري)'), 'abc');
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.clear(within(dialog).getByLabelText('رقم الشكوى (اختياري)'));
    await user.type(within(dialog).getByLabelText('رقم الشكوى (اختياري)'), `#${ticket}`);
    await user.type(within(dialog).getByLabelText('ملاحظات (اختياري)'), 'المرة التانية');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const table = await screen.findByRole('table');
    const row = within(table).getByRole('cell', { name: 'اتأخر 40 دقيقة' }).closest('tr')!;
    expect(within(row).getByText('كريم سعيد')).toBeInTheDocument();
    expect(within(row).getByText(`#${ticket}`)).toBeInTheDocument();
    expect(card('مخالفات المندوبين')).toBe('20.00 ج.م');
    expect(within(screen.getByRole('list', { name: 'الأكثر مخالفات' })).getByText('كريم سعيد')).toBeInTheDocument();
    expect(await sql('SELECT kind, audience, driver_id, amount, reason, notes, ticket_id FROM reward_records')).toEqual([
      { kind: 'penalty', audience: 'driver', driver_id: karim, amount: '20.00', reason: 'اتأخر 40 دقيقة', notes: 'المرة التانية', ticket_id: ticket },
    ]);

    const id = (await sql<{ id: number }[]>('SELECT id FROM reward_records'))[0]!.id;
    await user.click(within(row).getByRole('button', { name: `تفاصيل رقم ${id}` }));
    const details = screen.getByRole('dialog', { name: `مكافأة أو مخالفة رقم ${id}` });
    expect(within(details).getByText('مندوب: كريم سعيد (01011111111)')).toBeInTheDocument();
    expect(within(details).getByText('المرة التانية')).toBeInTheDocument();
    await user.click(within(details).getByRole('button', { name: 'إغلاق' }));

    await user.click(within(row).getByRole('button', { name: `تعديل رقم ${id}` }));
    const edit = screen.getByRole('dialog', { name: `تعديل رقم ${id}` });
    await user.clear(within(edit).getByLabelText('المبلغ (ج.م)'));
    await user.type(within(edit).getByLabelText('المبلغ (ج.م)'), '15');
    await user.click(within(edit).getByRole('button', { name: 'حفظ' }));
    await vi.waitFor(() => expect(card('مخالفات المندوبين')).toBe('15.00 ج.م'));

    await user.click(within(row).getByRole('button', { name: `حذف رقم ${id}` }));
    await user.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText('مفيش بيانات في الفترة دي')).toBeInTheDocument();
    expect(await sql('SELECT action FROM audit_log ORDER BY id')).toEqual([{ action: 'record.create' }, { action: 'record.update' }, { action: 'record.delete' }]);
  });

  it('a record settled with the courier (D6) can no longer be edited or deleted', async () => {
    const late = await regulation('تأخير', 'penalty', 'driver', 20);
    const id = await record(late, 'penalty', 'driver', karim, 20, 'اتأخر');
    const settled = (await sql<ResultSetHeader>('INSERT INTO driver_settlements (driver_id, orders, owed_to_him, he_holds, difference, payer) VALUES (?, 0, 0, 20, 20, ?)', [karim, 'driver'])).insertId;
    await sql('UPDATE reward_records SET settlement_id = ? WHERE id = ?', [settled, id]);
    renderWith(<RecordsPage />);
    const row = (await screen.findByRole('cell', { name: 'اتأخر' })).closest('tr')!;
    expect(within(row).getByText('اتصفّت')).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: `تعديل رقم ${id}` })).toBeNull();
    expect(within(row).queryByRole('button', { name: `حذف رقم ${id}` })).toBeNull();
  });

  it("searches by a courier's phone and a supplier's name, and filters by kind and who", async () => {
    const late = await regulation('تأخير', 'penalty', 'driver', 20);
    const fast = await regulation('أسرع مندوب', 'reward', 'driver', 30);
    const slow = await regulation('تأخير التجهيز', 'penalty', 'store', 50);
    await record(late, 'penalty', 'driver', karim, 20, 'اتأخر');
    await record(fast, 'reward', 'driver', karim, 30, 'أسرع الأسبوع');
    await record(slow, 'penalty', 'store', koshary, 50, 'التجهيز اتأخر');
    renderWith(<RecordsPage initialQuery="01011111111" />);
    const user = userEvent.setup();

    const reasons = async () => {
      const table = await screen.findByRole('table');
      return within(table)
        .getAllByRole('row')
        .slice(1)
        .map((r) => within(r).getAllByRole('cell')[7]!.textContent)
        .sort();
    };
    await vi.waitFor(async () => expect(await reasons()).toEqual(['أسرع الأسبوع', 'اتأخر']));
    expect(card('مكافآت المندوبين')).toBe('30.00 ج.م');
    expect(card('مخالفات الموردين')).toBe('0.00 ج.م');

    await user.clear(screen.getByRole('searchbox', { name: 'بحث' }));
    await user.type(screen.getByRole('searchbox', { name: 'بحث' }), 'الحادقة');
    await vi.waitFor(async () => expect(await reasons()).toEqual(['التجهيز اتأخر']));

    await user.clear(screen.getByRole('searchbox', { name: 'بحث' }));
    await user.selectOptions(screen.getByLabelText('النوع'), 'penalty');
    await vi.waitFor(async () => expect(await reasons()).toEqual(['اتأخر', 'التجهيز اتأخر']));
    await user.selectOptions(screen.getByLabelText('لمين'), 'driver');
    await vi.waitFor(async () => expect(await reasons()).toEqual(['اتأخر']));
  });
});
