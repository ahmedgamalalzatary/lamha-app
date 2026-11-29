import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { HomeLayoutPage } from '@/features/catalog/screens/HomeLayoutPage';
import { insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/home-screen' }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HomeLayoutPage />
    </QueryClientProvider>,
  );
}

const rowNames = () => within(screen.getByRole('list', { name: 'أقسام الشاشة الرئيسية' })).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'));

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  const store = await insertStore({ name: 'توصيلة ماركت' });
  await sql("INSERT INTO home_sections (id, title, background, ink, sort_order) VALUES (4, 'الأكثر طلباً', '#E8A33D', '#262626', 0)");
  await sql('INSERT INTO home_section_stores (section_id, store_id, sort_order) VALUES (4, ?, 0)', [store]);
  await sql("INSERT INTO banners (id, image, place, store_id, opens, active) VALUES (7, '/uploads/r.jpg', 'rail', ?, 'products', false)", [store]);
  await signInAs('01000000001');
});

describe('ترتيب الشاشة الرئيسية (H2; real API)', () => {
  it('lists every block in order, naming each section and rail; a rail switched off on its page says so', async () => {
    renderPage();
    await screen.findByRole('list', { name: 'أقسام الشاشة الرئيسية' });
    expect(rowNames()).toEqual([
      'نقاطي والمحفظة',
      'مربعات الرئيسية',
      'البنرات المتحركة',
      'كارت دعوة الأصدقاء',
      'العروض والكوبونات',
      'كل المطاعم',
      'شريط الفاتورة العائم',
      'قسم ملون: الأكثر طلباً',
      'شريط منتجات: توصيلة ماركت',
    ]);
    // H5: lamha's two new blocks start switched off.
    expect(within(screen.getByRole('listitem', { name: 'كل المطاعم' })).getByRole('switch', { name: 'ظاهر' })).toHaveAttribute('aria-checked', 'false');
    const rail = screen.getByRole('listitem', { name: 'شريط منتجات: توصيلة ماركت' });
    expect(within(rail).getByText('البنر موقوف من صفحة أشرطة المنتجات')).toBeInTheDocument();
  });

  it('moves a block and saves the order at once', async () => {
    renderPage();
    const user = userEvent.setup();
    const section = await screen.findByRole('listitem', { name: 'قسم ملون: الأكثر طلباً' });
    await user.click(within(section).getByRole('button', { name: 'تحريك لأعلى' }));
    await vi.waitFor(async () =>
      expect((await sql<{ block_key: string }[]>('SELECT block_key FROM home_layout ORDER BY sort_order')).map((r) => r.block_key)).toEqual([
        'points',
        'tiles',
        'carousel',
        'invite',
        'offers',
        'stores',
        'section:4',
        'cartbar',
        'rail:7',
      ]),
    );
    await vi.waitFor(() => expect(rowNames()[6]).toBe('قسم ملون: الأكثر طلباً'));
  });

  it('limits a block to some zones (H6)', async () => {
    const zone = (await sql<{ insertId: number }>("INSERT INTO zones (name, polygon) VALUES ('سنورس', '[]')")).insertId;
    renderPage();
    const user = userEvent.setup();
    const offers = await screen.findByRole('listitem', { name: 'العروض والكوبونات' });
    await user.click(within(offers).getByRole('button', { name: 'المناطق: كل المناطق' }));
    const dialog = screen.getByRole('dialog', { name: 'مناطق العروض والكوبونات' });
    await user.click(await within(dialog).findByRole('checkbox', { name: 'سنورس' }));
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await vi.waitFor(async () =>
      expect(await sql<{ zone_ids: number[] }[]>("SELECT zone_ids FROM home_layout WHERE block_key = 'offers'")).toEqual([{ zone_ids: [zone] }]),
    );
    expect(await within(offers).findByRole('button', { name: 'المناطق: سنورس' })).toBeInTheDocument();
  });

  it('hides a block with its switch', async () => {
    renderPage();
    const user = userEvent.setup();
    const points = await screen.findByRole('listitem', { name: 'نقاطي والمحفظة' });
    await user.click(within(points).getByRole('switch', { name: 'ظاهر' }));
    await vi.waitFor(async () => expect(await sql("SELECT visible FROM home_layout WHERE block_key = 'points'")).toEqual([{ visible: 0 }]));
    await vi.waitFor(() => expect(within(points).getByRole('switch', { name: 'ظاهر' })).toHaveAttribute('aria-checked', 'false'));
  });
});
