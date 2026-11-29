import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { BannersPage } from '@/features/offers/screens/BannersPage';
import { CouponsPage } from '@/features/offers/screens/CouponsPage';
import { DiscountsPage } from '@/features/offers/screens/DiscountsPage';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { pngFile, removeUpload } from '../utils/image';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/marketing/coupons' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

let store: number;
let shawarma: number;
const uploads: string[] = [];

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  store = await insertStore({ name: 'سارة سوشي' });
  shawarma = await insertProduct(store, await insertCategory(store, 'السوشي'), 'كومبو الفرايد', 350);
  await signInAs('01000000001');
});

afterEach(async () => {
  for (const path of uploads.splice(0)) await removeUpload(path);
});

describe('الكوبونات والقسائم (contract §11 A15; real API)', () => {
  it('makes a code for one store, who pays it and its limits; the table lists it', async () => {
    renderWith(<CouponsPage />);
    const user = userEvent.setup();
    expect(await screen.findByText('لا توجد كوبونات بعد')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'إضافة كوبون' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة كوبون' });
    await user.type(within(dialog).getByLabelText('الكود'), 'Black Friday');
    await user.type(within(dialog).getByLabelText('الاسم'), 'بلاك فرايداي');
    await within(dialog).findByRole('option', { name: 'سارة سوشي' });
    await user.selectOptions(within(dialog).getByLabelText('المتجر'), 'سارة سوشي');
    await user.type(within(dialog).getByLabelText('قيمة الخصم (ج.م)'), '6');
    await user.type(within(dialog).getByLabelText('الحد الأدنى للطلب (ج.م)'), '150');
    await user.type(within(dialog).getByLabelText('صالح حتى'), '2030-11-30');
    await user.selectOptions(within(dialog).getByLabelText('يتحمل الخصم'), 'المتجر');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const row = (await screen.findByText('Black Friday', { selector: 'td' })).closest('tr')!;
    expect(within(row).getByText('سارة سوشي')).toBeInTheDocument();
    expect(within(row).getByText('خصم 6 ج.م على 150 ج.م')).toBeInTheDocument();
    expect(within(row).getByText('المتجر')).toBeInTheDocument();
    const [saved] = await sql<{ store_id: number; value: string; min_order: string; paid_by: string; per_customer: number; ends_at: Date }[]>(
      'SELECT store_id, value, min_order, paid_by, per_customer, ends_at FROM coupons',
    );
    expect(saved).toMatchObject({ store_id: store, value: '6.00', min_order: '150.00', paid_by: 'store', per_customer: 1 });
    expect(saved!.ends_at).not.toBeNull();
  });

  it('a percentage with its cap; a code already in use says so', async () => {
    await sql("INSERT INTO coupons (code, code_key, title, kind, value, min_order, per_customer, paid_by) VALUES ('WELCOME', 'welcome', 'أهلاً', 'amount', 10, 0, 1, 'app')");
    renderWith(<CouponsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة كوبون' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة كوبون' });
    await user.type(within(dialog).getByLabelText('الكود'), 'welcome');
    await user.type(within(dialog).getByLabelText('الاسم'), 'خصم 20%');
    await user.selectOptions(within(dialog).getByLabelText('نوع الخصم'), 'نسبة مئوية');
    await user.type(within(dialog).getByLabelText('قيمة الخصم (%)'), '20');
    await user.type(within(dialog).getByLabelText('أقصى خصم (ج.م)'), '50');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(dialog).findByText('هذا الكود مستخدم في كوبون آخر')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('الكود'));
    await user.type(within(dialog).getByLabelText('الكود'), 'SAVE20');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    const row = (await screen.findByText('SAVE20', { selector: 'td' })).closest('tr')!;
    expect(within(row).getByText('خصم 20% (حتى 50 ج.م)')).toBeInTheDocument();
    expect(within(row).getByText('كل المتاجر')).toBeInTheDocument();
  });

  it('switches a code off', async () => {
    await sql("INSERT INTO coupons (code, code_key, title, kind, value, min_order, per_customer, paid_by) VALUES ('WELCOME', 'welcome', 'أهلاً', 'amount', 10, 0, 1, 'app')");
    renderWith(<CouponsPage />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('switch', { name: 'تفعيل WELCOME' }));
    await vi.waitFor(async () => expect(await sql('SELECT active FROM coupons')).toEqual([{ active: 0 }]));
  });
});

describe('البنرات المتحركة and أشرطة المنتجات (contract §11 A14, H1; real API)', () => {
  const addBanner = async () => {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة بنر' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة بنر' });
    expect(within(dialog).queryByLabelText('المكان')).not.toBeInTheDocument();
    await user.upload(within(dialog).getByLabelText('رفع صورة: صورة البنر'), pngFile());
    expect(await within(dialog).findByRole('img', { name: 'صورة البنر' })).toBeInTheDocument();
    await within(dialog).findAllByRole('option', { name: 'سارة سوشي' });
    await user.selectOptions(within(dialog).getByLabelText('المتجر'), 'سارة سوشي');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await screen.findByText('سارة سوشي', { selector: 'p' });
  };

  it('the carousel page adds a slide that opens its store', async () => {
    renderWith(<BannersPage place="carousel" />);
    expect(await screen.findByRole('heading', { name: 'البنرات المتحركة' })).toBeInTheDocument();
    expect(await screen.findByText('لا توجد بنرات بعد')).toBeInTheDocument();
    await addBanner();
    const [saved] = await sql<{ place: string; opens: string; image: string }[]>('SELECT place, opens, image FROM banners');
    expect(saved).toMatchObject({ place: 'carousel', opens: 'store' });
    uploads.push(saved!.image);
  });

  it('the rails page adds a rail over the store\'s products', async () => {
    renderWith(<BannersPage place="rail" />);
    expect(await screen.findByRole('heading', { name: 'أشرطة المنتجات' })).toBeInTheDocument();
    await addBanner();
    const [saved] = await sql<{ place: string; opens: string; image: string }[]>('SELECT place, opens, image FROM banners');
    expect(saved).toMatchObject({ place: 'rail', opens: 'products' });
    uploads.push(saved!.image);
  });

  it('a rail gets a title, a line under it and products from any stores, each with a sticker (H4)', async () => {
    const other = await insertStore({ name: 'توصيلة ماركت' });
    const tomato = await insertProduct(other, await insertCategory(other, 'الخضار'), 'عرض الطماطم', 15);
    renderWith(<BannersPage place="rail" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة بنر' }));
    const dialog = screen.getByRole('dialog', { name: 'إضافة بنر' });
    await user.upload(within(dialog).getByLabelText('رفع صورة: صورة البنر'), pngFile());
    await within(dialog).findByRole('img', { name: 'صورة البنر' });
    await within(dialog).findAllByRole('option', { name: 'سارة سوشي' });
    await user.selectOptions(within(dialog).getByLabelText('المتجر'), 'سارة سوشي');
    await user.type(within(dialog).getByLabelText('العنوان'), 'فطارك جاهز علي ذوقك');
    await user.type(within(dialog).getByLabelText('السطر تحت العنوان'), 'اختيارك بقي اسهل');

    // Products from two stores, in the order they were added.
    await user.selectOptions(within(dialog).getByLabelText('متجر المنتج'), 'توصيلة ماركت');
    await within(dialog).findByRole('option', { name: 'عرض الطماطم' });
    await user.selectOptions(within(dialog).getByLabelText('إضافة منتج'), 'عرض الطماطم');
    await user.selectOptions(within(dialog).getByLabelText('متجر المنتج'), 'سارة سوشي');
    await within(dialog).findByRole('option', { name: 'كومبو الفرايد' });
    await user.selectOptions(within(dialog).getByLabelText('إضافة منتج'), 'كومبو الفرايد');
    const picks = within(dialog).getByRole('list', { name: 'منتجات الشريط' });
    expect(within(picks).getAllByRole('listitem').map((li) => li.getAttribute('aria-label'))).toEqual(['عرض الطماطم', 'كومبو الفرايد']);
    await user.type(within(picks).getByLabelText('ملصق: عرض الطماطم'), 'وفر 5 ج.م');
    await user.click(within(picks).getByRole('button', { name: 'لأعلى: كومبو الفرايد' }));
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const row = (await screen.findByText('فطارك جاهز علي ذوقك', { selector: 'td p' })).closest('tr')!;
    expect(within(row).getByText('سارة سوشي')).toBeInTheDocument();
    expect(within(row).getByText('2 منتج مختار')).toBeInTheDocument();
    const [saved] = await sql<{ title: string; subtitle: string; image: string }[]>('SELECT title, subtitle, image FROM banners');
    expect(saved).toMatchObject({ title: 'فطارك جاهز علي ذوقك', subtitle: 'اختيارك بقي اسهل' });
    uploads.push(saved!.image);
    expect(await sql('SELECT product_id, sticker FROM rail_picks ORDER BY sort_order')).toEqual([
      { product_id: shawarma, sticker: null },
      { product_id: tomato, sticker: 'وفر 5 ج.م' },
    ]);
  });

  it('each page lists only its own place', async () => {
    await sql("INSERT INTO banners (image, place, store_id, opens) VALUES ('/uploads/a.jpg', 'carousel', ?, 'store'), ('/uploads/b.jpg', 'rail', ?, 'products')", [store, store]);
    const { unmount } = renderWith(<BannersPage place="carousel" />);
    expect(await screen.findAllByText('سارة سوشي', { selector: 'p' })).toHaveLength(1);
    unmount();
    renderWith(<BannersPage place="rail" />);
    expect(await screen.findAllByText('سارة سوشي', { selector: 'p' })).toHaveLength(1);
  });
});

describe('خصومات المنتجات (contract §11 A15; real API)', () => {
  it('sets a product\'s old price and who pays; ending it clears the old price', async () => {
    renderWith(<DiscountsPage />);
    const user = userEvent.setup();
    await screen.findByRole('option', { name: 'سارة سوشي' });
    await user.selectOptions(screen.getByLabelText('المتجر'), 'سارة سوشي');
    const row = (await screen.findByText('كومبو الفرايد')).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'خصم كومبو الفرايد' }));
    const dialog = screen.getByRole('dialog', { name: 'خصم كومبو الفرايد' });
    await user.type(within(dialog).getByLabelText('السعر قبل الخصم (ج.م)'), '300');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(dialog).findByText('السعر قبل الخصم يجب أن يكون أعلى من السعر')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('السعر قبل الخصم (ج.م)'));
    await user.type(within(dialog).getByLabelText('السعر قبل الخصم (ج.م)'), '400');
    await user.selectOptions(within(dialog).getByLabelText('يتحمل الخصم'), 'التطبيق');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(row).findByText('400.00 ج.م')).toBeInTheDocument();
    expect(await sql('SELECT old_price, discount_paid_by FROM products WHERE id = ?', [shawarma])).toEqual([{ old_price: '400.00', discount_paid_by: 'app' }]);

    await user.click(within(row).getByRole('button', { name: 'إنهاء خصم كومبو الفرايد' }));
    await vi.waitFor(async () => expect(await sql('SELECT old_price FROM products WHERE id = ?', [shawarma])).toEqual([{ old_price: null }]));
  });
});
