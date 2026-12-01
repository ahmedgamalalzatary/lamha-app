import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { InactiveProductsPage } from '@/features/products/screens/InactiveProductsPage';
import { StoreProductsPage } from '@/features/products/screens/StoreProductsPage';
import { insertCategory, insertProduct, insertStore } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { pngFile, removeUpload } from '../utils/image';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/products' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

const rowOf = async (name: string) => (await screen.findByRole('cell', { name: new RegExp(name) })).closest('tr')!;

/** The product dialog opens only once the store's categories are in (a product needs one). */
const categoriesLoaded = async (name: string) => within(await screen.findByRole('list', { name: 'الأقسام' })).findByText(name);

let store: number;

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001', 'أحمد');
  await signInAs('01000000001');
  store = await insertStore({ name: 'شاورما الساقية' });
});

describe('منتجات الموردين: categories (contract §11, §1.1 A10; real API)', () => {
  it("shows the chosen store's categories with their product counts, and switches store", async () => {
    const cat = await insertCategory(store, 'سندوتشات');
    await insertProduct(store, cat, 'شاورما فراخ', 85);
    const other = await insertStore({ name: 'كشري الحادقة' });
    await insertCategory(other, 'الكشري');
    renderWith(<StoreProductsPage initialStoreId={store} />);

    const categories = await screen.findByRole('list', { name: 'الأقسام' });
    expect(await within(categories).findByText('سندوتشات')).toBeInTheDocument();
    expect(within(categories).getByText('1 منتج')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText('المتجر'), String(other));
    // Another store's lists are new lists: find them again.
    expect(await screen.findByText('الكشري')).toBeInTheDocument();
    expect(within(screen.getByRole('list', { name: 'الأقسام' })).queryByText('سندوتشات')).toBeNull();
  });

  it('adds a category, moves it up and deletes an empty one', async () => {
    await insertCategory(store, 'سندوتشات', 0);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة قسم' }));
    const dialog = await screen.findByRole('dialog', { name: 'إضافة قسم' });
    await user.type(within(dialog).getByLabelText('اسم القسم'), 'وجبات');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const categories = screen.getByRole('list', { name: 'الأقسام' });
    const meals = (await within(categories).findByText('وجبات')).closest('li')!;
    await user.click(within(meals).getByRole('button', { name: 'تحريك لأعلى' }));
    await vi.waitFor(async () => {
      const rows = await sql<{ name: string }[]>('SELECT name FROM store_categories ORDER BY sort_order');
      expect(rows.map((r) => r.name)).toEqual(['وجبات', 'سندوتشات']);
    });

    await user.click(within(meals).getByRole('button', { name: 'حذف القسم' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'حذف القسم' })).getByRole('button', { name: 'تأكيد' }));
    await vi.waitFor(() => expect(within(categories).queryByText('وجبات')).toBeNull());
  });

  it('adds a sub-category under a main one (§8.4 circles), and says why a full category cannot be deleted', async () => {
    const cat = await insertCategory(store, 'فاكهه وخضروات');
    await insertProduct(store, cat, 'طماطم', 20);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'إضافة قسم' }));
    const dialog = await screen.findByRole('dialog', { name: 'إضافة قسم' });
    await user.type(within(dialog).getByLabelText('اسم القسم'), 'الخضار');
    await user.selectOptions(within(dialog).getByLabelText('القسم الرئيسي'), String(cat));
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const categories = screen.getByRole('list', { name: 'الأقسام' });
    const veg = (await within(categories).findByText('الخضار')).closest('li')!;
    expect(within(veg).getByText('قسم فرعي من فاكهه وخضروات')).toBeInTheDocument();
    const [row] = await sql<{ parent_id: number }[]>("SELECT parent_id FROM store_categories WHERE name = 'الخضار'");
    expect(row!.parent_id).toBe(cat);

    const main = within(categories).getByText('فاكهه وخضروات').closest('li')!;
    await user.click(within(main).getByRole('button', { name: 'حذف القسم' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'حذف القسم' })).getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('احذف منتجات القسم وأقسامه الفرعية أو انقلها أولاً');
  });
});

describe('منتجات الموردين: products (real API)', () => {
  it('adds a product with a photo and its calories, then switches it off', async () => {
    await insertCategory(store, 'سندوتشات');
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();
    // The button waits for the categories (a product needs one).
    await categoriesLoaded('سندوتشات');
    await user.click(screen.getByRole('button', { name: 'إضافة منتج' }));
    const dialog = await screen.findByRole('dialog', { name: 'إضافة منتج' });
    const save = within(dialog).getByRole('button', { name: 'حفظ' });
    expect(save).toBeDisabled();
    await user.type(within(dialog).getByLabelText('اسم المنتج'), 'شاورما فراخ');
    await user.type(within(dialog).getByLabelText('السعر (ج.م)'), '85.5');
    await user.type(within(dialog).getByLabelText('الوحدة (اختياري)'), 'سندوتش');
    await user.type(within(dialog).getByLabelText('السعرات الحرارية (اختياري)'), '450');
    await user.upload(within(dialog).getByLabelText('إضافة صورة: صور المنتج'), pngFile());
    expect(await within(dialog).findByRole('img', { name: 'الصورة الرئيسية' })).toBeInTheDocument();
    await user.click(save);

    const row = await rowOf('شاورما فراخ');
    expect(within(row).getByText('85.50 ج.م')).toBeInTheDocument();
    expect(within(row).getByText('سندوتشات')).toBeInTheDocument();
    const [saved] = await sql<{ price: string; unit: string; image: string; calories: number }[]>('SELECT price, unit, image, calories FROM products');
    expect(saved).toMatchObject({ price: '85.50', unit: 'سندوتش', calories: 450 });
    expect(saved!.image).toMatch(/^\/uploads\/catalog\//);

    await user.click(within(row).getByRole('switch', { name: 'متاح' }));
    await vi.waitFor(async () => {
      const [off] = await sql<{ active: number }[]>('SELECT active FROM products');
      expect(off!.active).toBe(0);
    });
    await removeUpload(saved!.image);
  });

  it('edits and deletes a product', async () => {
    const cat = await insertCategory(store, 'سندوتشات');
    await insertProduct(store, cat, 'شاورما فراخ', 85);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();
    await categoriesLoaded('سندوتشات');
    await user.click(within(await rowOf('شاورما فراخ')).getByRole('button', { name: 'تعديل' }));
    const dialog = await screen.findByRole('dialog', { name: 'تعديل منتج' });
    const price = within(dialog).getByLabelText('السعر (ج.م)');
    await user.clear(price);
    await user.type(price, '95');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(await rowOf('شاورما فراخ')).findByText('95.00 ج.م')).toBeInTheDocument();

    await user.click(within(await rowOf('شاورما فراخ')).getByRole('button', { name: 'حذف' }));
    await user.click(within(await screen.findByRole('dialog', { name: 'حذف المنتج' })).getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText('لا توجد منتجات')).toBeInTheDocument();
  });

  it("sets a product's choices: a required option group and base ingredients (§8.5)", async () => {
    const cat = await insertCategory(store, 'حلويات');
    await insertProduct(store, cat, 'بونبوني توفيكس', 0);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();
    await categoriesLoaded('حلويات');
    await user.click(within(await rowOf('بونبوني توفيكس')).getByRole('button', { name: 'تعديل' }));
    const dialog = await screen.findByRole('dialog', { name: 'تعديل منتج' });

    await user.click(within(dialog).getByRole('button', { name: 'إضافة مجموعة اختيارات' }));
    const group = within(dialog).getByRole('group', { name: 'مجموعة 1' });
    await user.type(within(group).getByLabelText('اسم المجموعة'), 'الوزن');
    await user.click(within(group).getByRole('switch', { name: 'مطلوب' }));
    await user.type(within(group).getByLabelText('اسم الاختيار 1'), 'ربع كيلو');
    await user.type(within(group).getByLabelText('فرق السعر 1 (ج.م)'), '58.75');
    await user.click(within(group).getByRole('button', { name: 'إضافة اختيار' }));
    await user.type(within(group).getByLabelText('اسم الاختيار 2'), 'نصف كيلو');
    await user.type(within(group).getByLabelText('فرق السعر 2 (ج.م)'), '116');

    await user.click(within(dialog).getByRole('button', { name: 'إضافة مكوّن' }));
    await user.type(within(dialog).getByLabelText('مكوّن 1'), '٥ اسبايسي ليمون');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));

    const row = await rowOf('بونبوني توفيكس');
    // Option groups and ingredients, each counted in its own column.
    await within(row).findByRole('cell', { name: '1 مجموعة' });
    expect(within(row).getByRole('cell', { name: '1 مكوّن' })).toBeInTheDocument();
    const options = await sql<{ name: string; price_delta: string; title: string; required: number }[]>(
      'SELECT o.name, o.price_delta, g.title, g.required FROM product_options o JOIN product_option_groups g ON g.id = o.group_id ORDER BY o.sort_order',
    );
    expect(options).toEqual([
      { name: 'ربع كيلو', price_delta: '58.75', title: 'الوزن', required: 1 },
      { name: 'نصف كيلو', price_delta: '116.00', title: 'الوزن', required: 1 },
    ]);
    expect(await sql('SELECT name FROM product_ingredients')).toEqual([{ name: '٥ اسبايسي ليمون' }]);
  });

  it('asks for a category before the first product', async () => {
    renderWith(<StoreProductsPage initialStoreId={store} />);
    expect(await screen.findByText('أضف قسماً أولاً، ثم أضف منتجاته')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إضافة منتج' })).toBeDisabled();
  });
});

describe('منتجات الموردين: حق التطبيق (D3; real API)', () => {
  it("sets a product's and a category's percent; empty follows the level above, said with its percent", async () => {
    await sql('UPDATE stores SET app_percent = 12 WHERE id = ?', [store]);
    const cat = await insertCategory(store, 'سندوتشات');
    const product = await insertProduct(store, cat, 'شاورما فراخ', 85);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();

    const row = await rowOf('شاورما فراخ');
    expect(await within(row).findByText('يتبع المورد ٪12')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'حق التطبيق لـ شاورما فراخ' }));
    let dialog = screen.getByRole('dialog', { name: 'حق التطبيق: شاورما فراخ' });
    const field = within(dialog).getByLabelText('حق التطبيق (%)');
    expect(field).toHaveAttribute('placeholder', 'يتبع المورد ٪12');
    await user.type(field, '120');
    expect(within(dialog).getByRole('button', { name: 'حفظ' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, '20');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(await rowOf('شاورما فراخ')).findByText('٪20')).toBeInTheDocument();
    expect((await sql<{ app_percent: string }[]>('SELECT app_percent FROM products WHERE id = ?', [product]))[0]!.app_percent).toBe('20.00');

    const categories = screen.getByRole('list', { name: 'الأقسام' });
    expect(within(categories).getByText('حق التطبيق: يتبع المورد ٪12')).toBeInTheDocument();
    await user.click(within(categories).getByRole('button', { name: 'حق التطبيق لقسم سندوتشات' }));
    dialog = screen.getByRole('dialog', { name: 'حق التطبيق: سندوتشات' });
    await user.type(within(dialog).getByLabelText('حق التطبيق (%)'), '15');
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(categories).findByText('حق التطبيق: ٪15')).toBeInTheDocument();

    // Emptied: the product follows its category again.
    await user.click(within(await rowOf('شاورما فراخ')).getByRole('button', { name: 'حق التطبيق لـ شاورما فراخ' }));
    dialog = screen.getByRole('dialog', { name: 'حق التطبيق: شاورما فراخ' });
    await user.clear(within(dialog).getByLabelText('حق التطبيق (%)'));
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    expect(await within(await rowOf('شاورما فراخ')).findByText('يتبع القسم ٪15')).toBeInTheDocument();
    expect((await sql<{ app_percent: string | null }[]>('SELECT app_percent FROM products WHERE id = ?', [product]))[0]!.app_percent).toBeNull();
  });
});

describe('منتجات غير فعالة (contract §11, §1.1 A11; real API)', () => {
  it("lists every store's switched-off products and switches one back on", async () => {
    const cat = await insertCategory(store, 'سندوتشات');
    await insertProduct(store, cat, 'شاورما فراخ', 85, true);
    await insertProduct(store, cat, 'شاورما لحمة', 110, false);
    renderWith(<InactiveProductsPage />);

    const row = await rowOf('شاورما لحمة');
    expect(within(row).getByText('شاورما الساقية')).toBeInTheDocument();
    expect(within(row).getByText('سندوتشات')).toBeInTheDocument();
    expect(screen.queryByRole('cell', { name: /شاورما فراخ/ })).toBeNull();

    const user = userEvent.setup();
    await user.click(within(row).getByRole('button', { name: 'تفعيل' }));
    expect(await screen.findByText('لا توجد منتجات غير فعالة')).toBeInTheDocument();
  });

  it('reports a failed switch-on even when another row was clicked right after it', async () => {
    const cat = await insertCategory(store, 'سندوتشات');
    const gone = await insertProduct(store, cat, 'كفتة', 70, false);
    await insertProduct(store, cat, 'شاورما لحمة', 110, false);
    renderWith(<InactiveProductsPage />);
    const first = await rowOf('كفتة');
    const second = await rowOf('شاورما لحمة');
    await sql('DELETE FROM products WHERE id = ?', [gone]);

    fireEvent.click(within(first).getByRole('button', { name: 'تفعيل' }));
    fireEvent.click(within(second).getByRole('button', { name: 'تفعيل' }));
    expect(await screen.findByText('العنصر غير موجود، ربما حُذف')).toBeInTheDocument();
    await vi.waitFor(async () => {
      const [row] = await sql<{ active: number }[]>("SELECT active FROM products WHERE name = 'شاورما لحمة'");
      expect(row!.active).toBe(1);
    });
  });
});
