import type { PartnerOrderDetails } from '@tawsela/shared';
import { act, renderHook } from '@testing-library/react-native';
import { createAudioPlayer } from 'expo-audio';
import * as Print from 'expo-print';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import { useNewOrderRing } from '@/features/partner/hooks/ring-loop';
import { orderSheet, printOrder, usePrinting } from '@/features/partner/print';

const order = (over: Partial<PartnerOrderDetails> = {}): PartnerOrderDetails => ({
  id: 7,
  code: '100007',
  status: 'pending_review',
  mode: 'delivery',
  scheduledFor: null,
  count: 2,
  itemsTotal: 170,
  couponDiscount: 0,
  total: 200,
  walletPaid: 0,
  invitePaid: 0,
  pointsPaid: 0,
  note: '',
  paymentMethod: 'cash',
  createdAt: '2026-12-21T12:00:00.000Z',
  request: null,
  customer: { name: 'منى علي', phone: '01554459196' },
  addressText: 'شارع 2، مبنى 2',
  deliveryFee: 30,
  serviceFee: 0,
  lines: [{ id: 1, name: 'شاورما فراخ', options: ['كبير'], removedIngredients: ['بصل'], note: 'سخنة', image: null, unitPrice: 85, quantity: 2 }],
  payoutOption: 'app_share',
  storeFromDriver: 153,
  driver: null,
  deliveredBy: 'platform',
  ...over,
});
/** The sheet's words, as they read on paper. */
const words = (html: string) => html.replace(/<style>[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
let phone: ((state: AppStateStatus) => void)[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  usePrinting.setState(false, true);
  phone = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((type, listener) => {
    if (type === 'change') phone.push(listener as never);
    return { remove: () => void (phone = phone.filter((l) => l !== (listener as never))) } as never;
  });
});
afterEach(() => jest.restoreAllMocks());

describe('the printed order (owner, 2026-12-21: the phone\'s default printing)', () => {
  it('has what the kitchen and the delivery need: the store, code, customer, address, items with their choices, and the money', () => {
    const text = words(orderSheet(order({ note: 'رن مرة واحدة', couponDiscount: 20, total: 180 }), 'شاورما الساقية', 'ar'));
    for (const part of ['شاورما الساقية', '100007', 'منى علي', '01554459196', 'شارع 2، مبنى 2', 'رن مرة واحدة', '2 × شاورما فراخ', 'كبير', 'بدون: بصل', 'سخنة', '170.00 ج.م', '30.00 ج.م', '-20.00 ج.م', '180.00 ج.م', 'الدفع عند الاستلام']) {
      expect(text).toContain(part);
    }
  });

  it('a pickup says so and has no address; one paid in full asks for nothing', () => {
    const text = words(orderSheet(order({ mode: 'pickup', addressText: null, deliveryFee: 0, total: 170, walletPaid: 170 }), 'شاورما الساقية', 'ar'));
    expect(text).toContain('استلام من المحل');
    expect(text).not.toContain('التوصيل إلى');
    expect(text).toContain('مدفوع بالكامل');
    expect(text).toContain('0.00 ج.م');
  });

  it("a pharmacy request prints the customer's text", () => {
    expect(words(orderSheet(order({ lines: [], request: { kind: 'product', text: 'بانادول اكسترا', image: null, priced: false, approveBy: null } }), 'صيدلية', 'ar'))).toContain('بانادول اكسترا');
  });

  it("the customer's words are printed as words, never run as HTML", () => {
    const html = orderSheet(order({ note: '<img src=x onerror=alert(1)> & "سريع"' }), 'A & B', 'en');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;سريع&quot;');
    expect(html).toContain('A &amp; B');
  });

  it('closing the print window without printing is not an error; a printer that fails is', async () => {
    jest.mocked(Print.printAsync).mockRejectedValueOnce(Object.assign(new Error('Printing did not complete'), { code: 'ERR_PRINT_INCOMPLETE' }));
    await expect(printOrder(order(), 'س', 'ar')).resolves.toBeUndefined();
    jest.mocked(Print.printAsync).mockRejectedValueOnce(Object.assign(new Error('job failed'), { code: 'ERR_PRINTING_JOB_FAILED' }));
    await expect(printOrder(order(), 'س', 'ar')).rejects.toThrow('job failed');
    expect(usePrinting.getState()).toBe(false);
  });

  it("on Android the print window covers the app: the ring goes on under it, and printing ends when the app is back", async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const player = createAudioPlayer(null);
    await renderHook(() => useNewOrderRing(true, true));
    let done = false;
    await act(async () => void printOrder(order(), 'س', 'ar').then(() => (done = true)));
    await act(async () => phone.forEach((l) => l('background')));
    expect(player.playing).toBe(true);
    expect(done).toBe(false);
    await act(async () => phone.forEach((l) => l('active')));
    expect(done).toBe(true);
    expect(player.playing).toBe(true);
    // Leaving the app itself hands the ring to the pushes, as before.
    await act(async () => phone.forEach((l) => l('background')));
    expect(player.playing).toBe(false);
  });
});
