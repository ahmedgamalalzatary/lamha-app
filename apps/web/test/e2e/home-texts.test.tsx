import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetSession } from '@/core/api/client';
import { HomeTextsPage } from '@/features/catalog/screens/HomeTextsPage';
import { insertUser, resetDb, signInAs, sql } from '../utils/db';
import { pngFile, removeUpload } from '../utils/image';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), usePathname: () => '/home-screen/texts' }));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <HomeTextsPage />
    </QueryClientProvider>,
  );
}

type Row = { carousel_title: string | null; points_title: string | null; offers_title: string | null; discounts_title: string | null; discounts_image: string | null };
const uploads: string[] = [];

beforeEach(async () => {
  forgetSession();
  await resetDb();
  await insertUser('admin', '01000000001');
  await signInAs('01000000001');
});

afterEach(async () => {
  for (const path of uploads.splice(0)) await removeUpload(path);
});

describe('نصوص وصور الرئيسية (H3; real API)', () => {
  it("shows the app's own words as hints while nothing is set", async () => {
    renderPage();
    const carousel = await screen.findByLabelText('عنوان البنرات المتحركة');
    expect(carousel).toHaveValue('');
    expect(carousel).toHaveAttribute('placeholder', 'العروض اللي تستاهل تجربها دلوقتي…');
    expect(screen.getByLabelText('عنوان نقاطي والمحفظة')).toHaveAttribute('placeholder', 'بدون عنوان');
  });

  it('saves the headings and a tile with its picture; an emptied field goes back to the app\'s words', async () => {
    renderPage();
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('عنوان البنرات المتحركة'), 'عروض نار 🔥');
    await user.type(screen.getByLabelText('عنوان نقاطي والمحفظة'), 'استخدم ووفر');
    const tile = screen.getByRole('group', { name: 'عروض حصرية لك' });
    await user.type(within(tile).getByLabelText('العنوان'), 'عروض ليك انت');
    await user.upload(within(tile).getByLabelText('رفع صورة: الصورة'), pngFile());
    expect(await within(tile).findByRole('img', { name: 'الصورة' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('تم الحفظ')).toBeInTheDocument();

    const [saved] = await sql<Row[]>('SELECT carousel_title, points_title, offers_title, discounts_title, discounts_image FROM home_texts');
    expect(saved).toMatchObject({ carousel_title: 'عروض نار 🔥', points_title: 'استخدم ووفر', offers_title: null, discounts_title: 'عروض ليك انت' });
    expect(saved!.discounts_image).toMatch(/^\/uploads\//);
    uploads.push(saved!.discounts_image!);

    await user.clear(screen.getByLabelText('عنوان نقاطي والمحفظة'));
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    await vi.waitFor(async () => expect((await sql<Row[]>('SELECT points_title FROM home_texts'))[0]!.points_title).toBeNull());
  });

  it('locks the fields while saving, so nothing typed then is lost', async () => {
    renderPage();
    const user = userEvent.setup();
    const field = await screen.findByLabelText('عنوان نقاطي والمحفظة');
    await user.type(field, 'استخدم ووفر');
    const real = globalThis.fetch;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (...args) => (await gate, real(...args)));
    await user.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(field).toBeDisabled();
    release();
    expect(await screen.findByText('تم الحفظ')).toBeInTheDocument();
    expect(field).toBeEnabled();
    vi.restoreAllMocks();
  });
});
