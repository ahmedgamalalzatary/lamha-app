import type { StoreImportStatus, StoreSnapshot } from '@tawsela/shared';
import { storeFileCsv, storeFileSheets } from '@tawsela/shared';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { StoreFileButtons } from '@/features/stores/components/StoreFileButtons';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('@/core/api/client', () => ({ api: { request } }));

const STATUS: StoreImportStatus = { state: 'none', photosDone: 0, photosTotal: 0, diff: null, skipped: [], code: null, problems: [] };
const DIFF = { store: [], cuisines: false, categories: { adds: [], changes: [], deletes: [] }, products: { adds: ['كولا'], changes: [], deletes: [] }, adds: 1, changes: 0, deletes: 0, problems: [] };
const SNAPSHOT: StoreSnapshot = {
  store: {
    name: 'ماركت', vertical: 'restaurant', layout: 'grid', logo: null, cover: null, deliveryMinutes: 30, minimumOrder: 0, deliveredBy: 'platform', pickupAllowed: false, payoutOption: null, appPercent: null, opensAt: '09:00',
    closesAt: '23:00', closedNow: false, busyMinutes: null, active: true, zone: 'المعادي', lat: null, lng: null, freeDeliveryFrom: null, freeDeliveryPaidBy: 'store', usesTiers: false, addressText: null,
  },
  cuisines: ['شاورما'],
  categories: [{ key: 'ق', parent: null, name: 'سندوتشات', image: null, sortOrder: 0, appPercent: null }],
  products: [
    {
      key: 'م', category: 'ق', name: 'كفتة', description: null, price: 70, oldPrice: null, discountPaidBy: 'store', unit: null, images: [], calories: null, active: true, sortOrder: 0, appPercent: null,
      optionGroups: [{ title: 'الحجم', required: true, maxChoices: 1, options: [{ name: 'كبير', priceDelta: 20 }] }],
      ingredients: ['بصل'],
    },
  ],
};

/** What GET …/import answers next. */
let status: StoreImportStatus;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  status = STATUS;
  request.mockReset();
  request.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path.endsWith('/preview')) return { diff: DIFF, problems: [], hash: 'h' };
    if (opts?.method === 'POST') status = { ...STATUS, state: 'photos', photosTotal: 40 };
    return status;
  });
});
afterEach(() => {
  vi.useRealTimers();
});

const show = () => render(<StoreFileButtons storeId={2} storeName="ماركت" canImport />);
const tick = () => act(() => vi.advanceTimersByTimeAsync(2100));

/** Picks a file, sees its preview and says yes. */
async function upload() {
  show();
  const file = new File([storeFileCsv(storeFileSheets(SNAPSHOT))], 'store.csv', { type: 'text/csv' });
  fireEvent.change(screen.getByLabelText('ملف بيانات المتجر'), { target: { files: [file] } });
  fireEvent.click(await screen.findByRole('button', { name: 'نعم' }));
  await screen.findByText('بيحمّل الصور: 0 من 40');
}

it('shows how far the photos are, then what was saved and which photos were left out', async () => {
  await upload();
  status = { ...status, photosDone: 10 };
  await tick();
  expect(screen.getByText('بيحمّل الصور: 10 من 40')).toBeInTheDocument();
  status = { ...status, state: 'saved', diff: DIFF, skipped: [{ sheet: 'المنتجات', row: 7, message: 'الصورة x: الموقع رجّع 404' }] };
  await tick();
  expect(screen.getByRole('dialog', { name: 'تم الاستبدال' })).toHaveTextContent('المنتجات، صف 7: الصورة x: الموقع رجّع 404');
  expect(screen.getByRole('button', { name: 'تحميل القائمة CSV' })).toBeInTheDocument();
});

it('a restarted server says the upload was cut and goes back to the preview, to press yes again', async () => {
  await upload();
  status = STATUS;
  await tick();
  expect(screen.getByText(/الرفع اتقطع/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'نعم' })).toBeEnabled();
});

it('no answer for a moment does not end the upload', async () => {
  await upload();
  request.mockRejectedValueOnce(new Error('network'));
  await tick();
  status = { ...status, photosDone: 20 };
  await tick();
  expect(screen.getByText('بيحمّل الصور: 20 من 40')).toBeInTheDocument();
});

it('follows an upload already running when the page opens, and opens its window again', async () => {
  status = { ...STATUS, state: 'photos', photosDone: 20, photosTotal: 40 };
  show();
  const button = await screen.findByRole('button', { name: 'جاري الرفع 50%' });
  expect(screen.queryByRole('button', { name: 'رفع ملف' })).toBeNull();
  fireEvent.click(button);
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'جاري حفظ الملف' })).toBeInTheDocument());
});
