import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { PartnerProductsPage } from '@/features/partner/screens/PartnerProductsPage';
import { ProductImagesPage } from '@/features/products/screens/ProductImagesPage';
import { StoreProductsPage } from '@/features/products/screens/StoreProductsPage';
import { insertCategory, insertProduct, insertStore, linkPartner } from '../utils/catalog';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { pngFile, removeUpload } from '../utils/image';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/products/images' }));

function renderWith(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}

const A = '/uploads/catalog/a.jpg';
const B = '/uploads/catalog/b.jpg';
const C = '/uploads/catalog/c.jpg';
const imagesOf = async (id: number) => (await sql<{ images: string[] | string; image: string | null }[]>('SELECT images, image FROM products WHERE id = ?', [id]))[0]!;
const parsed = (v: string[] | string) => (typeof v === 'string' ? (JSON.parse(v) as string[]) : v);

let store: number;
let category: number;

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001', 'أحمد');
  store = await insertStore({ name: 'شاورما الساقية' });
  category = await insertCategory(store, 'سندوتشات');
});

describe('a product\'s photos (D18; real API)', () => {
  it('orders up to 6 photos in the product dialog, the first the main one, and deletes one', async () => {
    await signInAs('01000000001');
    const id = await insertProduct(store, category, 'شاورما فراخ', 85);
    await sql('UPDATE products SET images = ?, image = ? WHERE id = ?', [JSON.stringify([A, B, C]), A, id]);
    renderWith(<StoreProductsPage initialStoreId={store} />);
    const user = userEvent.setup();

    const row = (await screen.findByRole('cell', { name: /شاورما فراخ/ })).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'تعديل' }));
    const dialog = await screen.findByRole('dialog', { name: 'تعديل منتج' });
    const photos = within(dialog).getByRole('list', { name: 'صور المنتج' });
    expect(within(photos).getAllByRole('img').map((i) => i.getAttribute('alt'))).toEqual(['الصورة الرئيسية', 'الصورة 2', 'الصورة 3']);
    expect(within(photos).getByRole('button', { name: 'قدّم الصورة الرئيسية' })).toBeDisabled();

    await user.click(within(photos).getByRole('button', { name: 'قدّم الصورة 3' }));
    await user.click(within(photos).getByRole('button', { name: 'حذف الصورة الرئيسية' }));
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    await waitFor(async () => expect(parsed((await imagesOf(id)).images)).toEqual([C, B]));
    expect((await imagesOf(id)).image).toBe(C);
  });

  it('صور المنتجات: every product with its photos, by store and without a photo, and replaces one', async () => {
    await signInAs('01000000001');
    const withPhoto = await insertProduct(store, category, 'شاورما فراخ', 85);
    await sql('UPDATE products SET images = ?, image = ? WHERE id = ?', [JSON.stringify([A, B]), A, withPhoto]);
    await insertProduct(store, category, 'كفتة', 60);
    const other = await insertStore({ name: 'كشري التحرير' });
    await insertProduct(other, await insertCategory(other, 'كشري'), 'كشري كبير', 40);
    renderWith(<ProductImagesPage />);
    const user = userEvent.setup();

    const grid = await screen.findByRole('list', { name: 'المنتجات' });
    await within(grid).findByText('كشري كبير');
    expect(within(grid).getAllByRole('listitem')).toHaveLength(3);
    const card = within(grid).getByText('شاورما فراخ').closest('li')!;
    expect(within(card).getAllByRole('img')).toHaveLength(2);
    expect(within(within(grid).getByText('كفتة').closest('li')!).getByText('بدون صورة')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'بدون صورة بس' }));
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'المنتجات' })).queryByText('شاورما فراخ')).toBeNull());
    await user.selectOptions(screen.getByLabelText('المورد'), String(other));
    await waitFor(() => expect(within(screen.getByRole('list', { name: 'المنتجات' })).getAllByRole('listitem')).toHaveLength(1));
    await user.click(screen.getByRole('checkbox', { name: 'بدون صورة بس' }));
    await user.selectOptions(screen.getByLabelText('المورد'), '');

    const again = (await within(await screen.findByRole('list', { name: 'المنتجات' })).findByText('شاورما فراخ')).closest('li')!;
    await user.upload(within(again).getByLabelText('استبدال الصورة 2: شاورما فراخ'), pngFile());
    let saved: string[] = [];
    await waitFor(async () => {
      saved = parsed((await imagesOf(withPhoto)).images);
      expect(saved[1]).toMatch(/^\/uploads\/catalog\/[0-9a-f-]{36}\.jpg$/);
    });
    expect(saved[0]).toBe(A);
    await removeUpload(saved[1]!);
  });

  it("/partner uploads its product's photos through its own route", async () => {
    await linkPartner(await insertUser('partner', '01000000002'), store);
    await signInAs('01000000002');
    const id = await insertProduct(store, category, 'كفتة', 60);
    renderWith(<PartnerProductsPage />);
    const user = userEvent.setup();

    const row = (await screen.findByRole('cell', { name: /كفتة/ })).closest('tr')!;
    await user.click(within(row).getByRole('button', { name: 'تعديل' }));
    const dialog = await screen.findByRole('dialog', { name: 'تعديل منتج' });
    await user.type(within(dialog).getByLabelText('السعرات الحرارية (اختياري)'), '300');
    await user.upload(within(dialog).getByLabelText('إضافة صورة: صور المنتج'), pngFile());
    await within(dialog).findByRole('img', { name: 'الصورة الرئيسية' });
    await user.click(within(dialog).getByRole('button', { name: 'حفظ' }));
    let image: string | null = null;
    await waitFor(async () => {
      image = (await imagesOf(id)).image;
      expect(image).toMatch(/^\/uploads\/catalog\//);
    });
    expect(await sql('SELECT calories FROM products WHERE id = ?', [id])).toEqual([{ calories: 300 }]);
    await removeUpload(image!);
  });
});
