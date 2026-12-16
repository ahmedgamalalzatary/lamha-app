import { describe, expect, it } from 'vitest';
import { customerStatusNotice, isExpoPushToken, notice, requestPricedNotice } from '../../src/notification.js';

describe('notification texts (contract §8.14, §9, §10)', () => {
  it('tells the customer the steps they care about, in their language', () => {
    expect(customerStatusNotice('preparing', 'delivery', '506898', 'ar')).toEqual({ kind: 'order_accepted', title: 'تم قبول طلبك', body: 'طلبك #506898 قيد التجهيز الآن' });
    expect(customerStatusNotice('out_for_delivery', 'delivery', '506898', 'en')?.title).toBe('Your order is on its way');
    expect(customerStatusNotice('delivered', 'delivery', '506898', 'ar')?.title).toBe('تم توصيل طلبك');
    expect(customerStatusNotice('rejected', 'delivery', '506898', 'ar')?.title).toBe('تم رفض طلبك');
  });

  it('a pickup is ready to pick up and then picked up; "ready" for a delivery says nothing', () => {
    expect(customerStatusNotice('ready', 'pickup', '1', 'ar')?.title).toBe('طلبك جاهز للاستلام');
    expect(customerStatusNotice('delivered', 'pickup', '1', 'ar')?.title).toBe('تم استلام طلبك');
    expect(customerStatusNotice('ready', 'delivery', '1', 'ar')).toBeNull();
    expect(customerStatusNotice('pending_review', 'delivery', '1', 'ar')).toBeNull();
  });

  it('words the store\'s, the delivery man\'s and the skip notices', () => {
    expect(notice('new_order', 'ar', { code: '506898' })).toEqual({ kind: 'new_order', title: 'طلب جديد', body: 'وصلك طلب جديد #506898' });
    expect(notice('offer', 'ar', { code: '506898', store: 'بطاطس' }).body).toBe('طلب #506898 من بطاطس متاح الآن');
    expect(notice('order_ready', 'en', { code: '506898' }).title).toBe('Order ready');
    expect(notice('skip_warning', 'ar', { count: '2' }).body).toContain('2');
    expect(notice('skip_block', 'ar', { time: '9:15 PM' }).body).toContain('9:15 PM');
  });

  it('tells the store its courier left before تم التجهيز (B4)', () => {
    expect(notice('order_out_store', 'ar', { code: '506898' })).toEqual({ kind: 'order_out_store', title: 'المندوب خرج بالطلب', body: 'المندوب خرج بالطلب #506898 للتوصيل' });
    expect(notice('order_out_store', 'en', { code: '506898' }).body).toBe('The courier left with order #506898');
  });

  it('recognises an Expo push token', () => {
    expect(isExpoPushToken('ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]')).toBe(true);
    expect(isExpoPushToken('ExpoPushToken[abc]')).toBe(true);
    expect(isExpoPushToken('fcm-token')).toBe(false);
  });

  it('asks the customer to approve the price a pharmacy set on their request within 30 minutes (L7 #19)', () => {
    expect(requestPricedNotice('100012', 120, 133, 'ar')).toEqual({
      kind: 'order_priced',
      title: 'الصيدلية سعّرت طلبك',
      body: 'طلبك #100012 بـ 120.00 ج.م، والإجمالي مع التوصيل 133.00 ج.م. وافق عليه خلال 30 دقيقة',
    });
    expect(requestPricedNotice('100012', 120, 133, 'en').body).toBe('Order #100012 is 120.00 EGP; 133.00 EGP with the delivery. Approve it within 30 minutes');
  });

  it('words the approval notices for the customer and the pharmacy (L7 #19)', () => {
    expect(notice('order_expired', 'ar', { code: '100012' })).toEqual({
      kind: 'order_expired',
      title: 'اتلغى طلبك',
      body: 'عدّت 30 دقيقة من غير موافقة على سعر طلبك #100012. تقدر تبعته لصيدلية تانية',
    });
    expect(notice('order_approved', 'ar', { code: '100012' }).body).toBe('العميل وافق على سعر الطلب #100012، جهّزه');
    expect(notice('order_declined', 'ar', { code: '100012' }).body).toBe('اتلغى الطلب #100012 من غير موافقة العميل على السعر');
  });

  it('tells the customer, the store and the courier that an order was cancelled (D1)', () => {
    expect(notice('order_cancelled', 'ar', { code: '100012' })).toEqual({
      kind: 'order_cancelled',
      title: 'اتلغى طلبك',
      body: 'اتلغى طلبك #100012. أي فلوس دفعتها من المحفظة أو بالنقاط رجعتلك',
    });
    expect(notice('order_cancelled_store', 'ar', { code: '100012', reason: 'غيرت رأيي' }).body).toBe('اتلغى الطلب #100012: غيرت رأيي');
    expect(notice('order_cancelled_driver', 'en', { code: '100012' }).body).toBe('Order #100012 was cancelled; do not carry on with it');
  });

  it("tells a courier of his reward, and a store's partners of its reward or penalty (D5)", () => {
    expect(notice('driver_reward', 'ar', { amount: '20.00 ج.م', reason: 'أسرع توصيل' })).toEqual({ kind: 'driver_reward', title: 'مكافأة جديدة', body: 'اتضافلك 20.00 ج.م: أسرع توصيل' });
    expect(notice('store_reward', 'ar', { amount: '50.00 ج.م', reason: 'تقييم عالي' }).body).toBe('اتضاف لحساب المتجر 50.00 ج.م: تقييم عالي');
    expect(notice('store_penalty', 'ar', { amount: '30.00 ج.م', reason: 'تأخير في التجهيز' })).toEqual({
      kind: 'store_penalty',
      title: 'مخالفة جديدة',
      body: 'اتخصم من حساب المتجر 30.00 ج.م: تأخير في التجهيز',
    });
    expect(notice('store_penalty', 'en', { amount: 'EGP 30.00', reason: 'Slow' }).body).toBe("EGP 30.00 deducted from the store's account: Slow");
  });
});
